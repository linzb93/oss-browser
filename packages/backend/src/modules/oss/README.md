# OSS 模块说明文档

## 1. 核心职责

本模块负责应用程序的对象存储服务（OSS）统一管理。它采用适配器模式设计，旨在支持多种云存储服务商（目前已实现阿里云 OSS）。主要功能包括：

- **文件管理**：文件的上传、下载、删除、复制、重命名。
- **目录管理**：创建目录、递归上传文件夹、获取文件列表（prev/next 双向翻页）。
- **多云适配**：通过统一的抽象基类屏蔽不同云厂商 SDK 的差异。
- **进度管理**：管理文件上传任务的状态，通过 `WindowService` 向渲染进程推送进度信息。

## 2. 关键文件索引

| 文件路径 | 说明 |
| :--- | :--- |
| [oss.controller.ts](oss.controller.ts) | **IPC 接口层**，频道前缀 `oss/`。 |
| [oss.service.ts](oss.service.ts) | **核心业务层**。持有当前适配器实例（通过 `OSS_ADAPTER` 注入），维护 `copiedFile`（右键复制）与 `currentPath`（当前目录）状态，负责文件/目录预处理（如递归读取本地目录）与上传任务的生命周期（进度监听、状态更新、完成通知）。 |
| [oss.module.ts](oss.module.ts) | **模块装配**。用 `useFactory` `new` 出适配器实例，并以 `OSS_ADAPTER` 令牌注入给 `OssService`。 |
| [oss-adapter.ts](oss-adapter.ts) | **适配器依赖契约** `OssAdapterDeps`：适配器不是 Nest provider，创建时显式传入 `accountService` 与 `utilService`。 |
| [oss.constants.ts](oss.constants.ts) | **注入令牌** `OSS_ADAPTER`。 |
| [modules/events/oss.events.ts](modules/events/oss.events.ts) | **事件总线** `OssEventsService`，用 RxJS `Subject` 广播上传成功（`added$`）与删除（`removed$`）事件。 |
| [modules/events/oss-events.module.ts](modules/events/oss-events.module.ts) | 单独的事件模块，供历史模块只依赖事件而不依赖整个 OSS 模块。 |
| [oss.dto.ts](oss.dto.ts) | **内部类型定义**：`AddOptions`（上传参数）、`IFileItem`、`AppConstructorOptions`、`BucketObject`。 |
| [adapter/Base.ts](adapter/Base.ts) | **抽象基类** `BaseOss`，定义了所有 OSS 适配器必须实现的接口规范（如 `init`, `upload`, `download`, `getFileList` 等）。 |
| [adapter/Ali/Impl.ts](adapter/Ali/Impl.ts) | **阿里云适配器**（`AliOssAdapter`），继承自 `BaseOss`，基于 `ali-oss` SDK 实现具体 OSS 操作，包含分片上传等底层处理。 |
| [clients/ali-oss/](clients/ali-oss/) | **阿里云 SDK 客户端封装**：`AliOssClient`（SDK 包装）、`AliOssService`（凭据校验 / 拉取 bucket 列表）、`AliOssModule`（导出 `AliOssService`）。 |

## 3. 核心逻辑图解

### 3.1 模块类结构图 (Class Diagram)

```mermaid
classDiagram
    class OssService {
        +getFileList(data)
        +addDirectory(params)
        +copyFile(source, target)
        +renameFile(source, target)
        +deleteFile(paths)
        +upload(data)
        +copyOnlineFile(data)
        +download(paths)
        +getBuckets(options)
        +setCopiedFile(file)
        +setCurrentPath(path)
        +init()
    }

    class BaseOss {
        <<abstract>>
        +init()
        +getFileList(data)
        +deleteFile(url)
        +copyFile(source, target)
        +renameFile(source, target)
        +head(name)
        +addDirectory(params)
        +upload(prefix, item)
        +putStream(prefix, item)
        +addUploadListener(cb)
        +getBuckets()
        +download(path)
    }

    class AliOssAdapter {
        -client: AliOssClient
        +init()
        +upload()
        +download()
        +getFileList()
    }

    OssService --> BaseOss : OSS_ADAPTER 注入
    BaseOss <|-- AliOssAdapter : extends
```

### 3.2 上传流程时序图 (Sequence Diagram)

```mermaid
sequenceDiagram
    participant Renderer as 渲染进程
    participant Service as OssService
    participant Adapter as AliOssAdapter
    participant Events as OssEventsService
    participant Timer as RxJS interval

    Renderer->>Service: 发起上传请求 (oss/upload)
    Service->>Service: 解析文件列表 (处理目录递归)
    Service->>Service: 初始化状态列表 (statusList)

    par 并行执行
        loop 遍历文件列表
            Service->>Adapter: 调用 upload(prefix, item)
            alt 小文件 (小于 sizeBoundary)
                Adapter->>Adapter: put 上传
            else 大文件
                Adapter->>Adapter: multipartUpload 分片上传
            end
            Adapter-->>Service: 进度回调 (via addUploadListener)
            Service->>Service: 更新 statusList
        end

        loop 每 2 秒 (RxJS interval)
            Timer->>Service: 触发定时器
            Service-->>Renderer: postRenderer('upload-progress', { type: 'uploading', data })
        end
    end

    opt 所有任务完成
        Service-->>Renderer: postRenderer('upload-progress', { type: 'upload-finished', data })
        Service->>Events: emitAdded({ prefix, names })
    end
```

## 4. 注意事项

1.  **上传进度推送机制**：
    为了避免频繁 IPC 通信导致性能问题，上传进度并非实时推送。`oss.service.ts` 使用 RxJS 的 `interval(2000)` 创建了一个定时器，每 **2 秒** 采样一次当前的 `statusList`，通过 `WindowService.postRenderer('upload-progress', ...)` 推送（最终经 `main-post` 频道送达渲染层，渲染层用 `handleMainPost('upload-progress', cb)` 接收）。

2.  **大文件上传策略**：
    在 `adapter/Ali/Impl.ts` 中，会根据 `sizeBoundary` (默认为 20MB) 判断上传方式。
    - 小于 20MB：使用普通 `put` 上传。
    - 大于 20MB：自动切换为 `multipartUpload` (分片上传)，并支持进度回调。

3.  **下载依赖**：
    下载功能（`adapter/Ali/Impl.ts` 的 `download`）依赖 `UtilService.download`（通过 `OssAdapterDeps.utilService` 注入）完成落盘与进度推送。适配器会先展开目录、计算本地相对路径与在线地址，再批量调用下载服务。

4.  **适配器扩展**：
    若需添加新的云存储支持（如腾讯云、AWS S3），需在 `adapter/` 目录下新建实现类，继承 `BaseOss` 并实现所有抽象方法，然后在 [oss.module.ts](oss.module.ts) 的 `useFactory` 里创建对应实例，并以 `OSS_ADAPTER` 令牌注册。目前只注册了阿里云适配器。
