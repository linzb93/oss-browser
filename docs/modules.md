# 模块详细设计

本文档深入解析 `oss-browser` 各核心业务模块的设计与实现。后端已重构为 **NestJS 微服务**，业务模块位于 `packages/backend/src/modules/<module>/`，每个模块一般是 `xxx.module.ts` / `xxx.controller.ts` / `xxx.service.ts` / `xxx.repository.ts` / `dto/`（部分有 `xxx.events.ts`）。IPC 频道由 `@Controller('domain')` + `@IpcHandle('camelCaseAction')` 声明。

## 1. 账号模块 (Account Module)

### 职责
- 管理用户添加的 OSS 账号（AccessKeyId、AccessKeySecret、Bucket、domain 等）。
- 记录默认账号 ID（`app_meta.defaultAppId`），实现自动登录。

### 实现细节
- **数据存储**：使用 `TypeORM + better-sqlite3` 存储在 `<userData>/UserData/data.sqlite` 的 `account` 表中；默认账号 ID 存在 `app_meta` 表。
- **主进程逻辑**：
  - `account.controller.ts`：`@Controller('account')`，声明 `getList` / `getItem` / `getCurrent` / `setCurrent` / `save` / `getDefaultAppId` / `setDefaultAppId` / `remove` 等频道。
  - `account.service.ts`：负责增删改查与默认账号切换；保存前用 `AliOssService.validate()` 校验密钥。
  - `account.repository.ts`：账号表访问层；新增账号时在同一事务写入账号行、默认设置行、默认账号 ID。
  - `account.events.ts`：`AccountEventsService`（RxJS `Subject`），广播 `currentChanged$` / `defaultChanged$`。
- **关键流程（自动登录 / 适配器初始化）**：
  启动应用 → 读取默认账号 ID（`AppMetaRepository.getDefaultAppId`）→ 获取账号详情 → 通过 `AccountEventsService` 通知订阅方 →
  `OssService.onModuleInit()` 订阅到 `currentChanged$` / `defaultChanged$` 后调用 `this.init()` → 适配器 `init()` 用当前账号重建客户端 → 自动进入文件列表。
- **前端**：`hooks/service/useAccount.ts` 的 `boostrap()` 在挂载时读取默认账号 ID、加载账号列表匹配当前账号并拉取设置；账号界面由 `components/AccountPane.vue` 与 `components/AddAccountDialog.vue` 提供。

## 2. OSS 模块 (OSS Module)

### 职责
- 封装不同云厂商的 OSS 操作接口。
- 处理文件上传、下载、删除、重命名等核心业务。
- 处理大文件上传的分片逻辑与进度回调。

### 架构设计
采用**适配器模式 (Adapter Pattern)** 实现多云支持：

```typescript
// packages/backend/src/modules/oss/adapter/Base.ts
// 抽象基类，代码中统一以 BaseOss 引入（默认导出）
abstract class BaseOss {
  abstract init(): Promise<void>;
  abstract getFileList(data: GetFileListParams): Promise<GetFileListResult>;
  abstract deleteFile(paths: string): Promise<any>;
  abstract copyFile(sourcePath: string, targetPath: string): Promise<void>;
  abstract renameFile(sourcePath: string, targetPath: string): Promise<void>;
  abstract upload(prefix: string, item: { ossPath: string; localPath: string }): Promise<void>;
  abstract putStream(prefix: string, item: { ossPath: string; stream: Readable; size: number }): Promise<void>;
  abstract addUploadListener(cb: (data: { path: string; progress: number; size: number }) => void): void;
  abstract getBuckets(): Promise<BucketObject[]>;
  abstract download(path: string): Promise<void>;
  // ...
}

// packages/backend/src/modules/oss/adapter/Ali/Impl.ts
// 阿里云实现（默认导出，OssModule 中按 AliOssAdapter 引入），内部持有 AliOssClient
class AliOssAdapter extends BaseOss {
  // 实现具体的阿里云 OSS 调用逻辑
}
```

适配器实例在 `oss.module.ts` 里由 `useFactory` `new AliOssAdapter(...)` 创建，并以注入令牌 `OSS_ADAPTER`（`oss.constants.ts`）提供给 `OssService`。适配器需要的 `accountService` / `utilService` 通过 `oss-adapter.ts` 的 `OssAdapterDeps` 显式传入。

### 关键逻辑
1.  **文件列表获取**：前端 `request('oss/getList', { prefix, pageSize, direction })` → `OssController.getList` → `OssService.getFileList` → `this.app.getFileList(data)`（`this.app` 即注入的 `OSS_ADAPTER` 适配器）→ 返回 `{ list, hasNext, hasPrev, page }`（`direction` 支持 `reset` / `next` / `prev` 双向翻页）。
2.  **文件上传**：
    - 支持文件与文件夹拖拽上传（`components/fileTransfer/FileUpload.vue`、`hooks/service/useTransfer.ts`）。
    - 文件夹上传通过 `readDirectoryRecursively`（`oss.service.ts`）递归读取所有文件。
    - 使用 `RxJS` 的 `interval(2000)` 采样 `statusList`，通过 `WindowService.postRenderer('upload-progress', ...)` 推送到渲染层（经 `main-post` 频道，渲染层用 `handleMainPost('upload-progress', cb)` 接收）；全部完成后推送 `type: 'upload-finished'` 并 `ossEvents.emitAdded(...)`。
    - 补充：`utils/request/impl.ts` 的 `request.send` 目前把接收频道硬编码为 `oss-upload-receiver`（`components/Progress.vue` 仍调用 `request.send('oss/upload', ...)` 监听进度）；但真实的进度推送以 `main-post` 的 `upload-progress` 为准，详见 [ipc.md](./ipc.md)。
3.  **账号切换**：`OssService.onModuleInit()` 订阅 `AccountEventsService` 的 `currentChanged$` / `defaultChanged$`，变更时调用 `this.init()` 重新初始化适配器，无需手动重启。

## 3. 设置模块 (Setting Module)

### 职责
- 管理账号级配置，如图片预览倍率、默认首页、复制模板 ID、上传后是否删除源文件等。

### 实现细节
- 配置存储在 SQLite 的 `setting` 表中，每个账号一行（`account_id` 唯一），默认值来自 `modules/setting/defaults.ts` 的 `defaultSetting`。
- `setting.controller.ts` 声明 `get` / `save` / `setHome`；`setting.service.ts` 读取当前默认账号的设置，无账号或无记录时返回默认值；`setting.repository.ts` 负责按 `account_id` 查询与覆盖保存。
- 前端通过 `hooks/common/useSetting.ts`（`useSettingStore`）获取配置，并根据配置调整 UI（如是否显示图片缩略图）。

## 4. 收藏与历史 (Collect & History)

### 收藏模块
- **功能**：允许用户将常用的 OSS 路径（如 `images/2023/work/`）添加到收藏夹。
- **实现**：`collect.controller.ts`（`getList` / `add` / `set`）、`collect.service.ts`、`collect.repository.ts`，按账号隔离；整体覆盖保存时在事务里「先删后插」，`position` 表达顺序。前端通过 `components/CollectPane.vue` 展示。

### 历史模块
- **功能**：自动记录用户上传成功的文件历史。
- **实现**：
  - 上传完成时 `OssEventsService` 触发 `added$`；删除对象时触发 `removed$`。
  - `HistoryService.onApplicationBootstrap()` 里 `init()` 订阅上述事件，写入 / 清理历史记录（`added$` → `add()` 批量插入，`removed$` → `removeByPaths()`）。
  - 前端支持分页查询（`history/getList`），界面由 `components/UploadHistory.vue` 提供。
  - 应用每次启动时（`onApplicationBootstrap`）调用 `HistoryService.cleanExpired()`，清理 `create_time` 早于 `RETENTION_DAYS`（15 天）的记录。
  - 主要方法：`get` / `add` / `remove` / `removeByPaths` / `cleanExpired`（见 `history.service.ts`、`history.repository.ts`）。

## 5. 模板 (Template)

### 模板模块 (Template)
- **痛点**：运营人员上传图片后，往往需要拼接成特定的 HTML/Markdown 格式。
- **解决方案**：允许用户自定义“复制模板”，支持变量替换 `${width}`、`${height}`、`${url}`。
- **实现**：
  - 前端提供模板编辑器 `components/TemplateEditor.vue`。
  - `template.controller.ts` 声明 `getDetail` / `getList` / `add` / `edit` / `remove` / `copy`；`template.service.ts` 的 `copy()` 读取设置里的 `copyTemplateId`，按 `pixel` 换算宽高后替换 `${width}` `${height}` `${url}`，再通过 `UtilService.copy()` 写入剪贴板。
  - `getList` 不返回 `content` 字段以减少传输，详情需调用 `getDetail`。

## 6. 前端业务模块 (Views)

> 说明：渲染层没有 `views/` 目录，页面由 `App.vue` + `components/` + `hooks/` 组成。

### 账号 / 登录
- 组件：`components/AccountPane.vue`（账号列表/切换）、`components/AddAccountDialog.vue`（新增账号弹窗）。
- Hook：`hooks/service/useAccount.ts`（`currentAccount` / `hasNoAccount` / `boostrap` / `getAccountList` / `saveAccount` 等），负责默认账号读取与自动登录。

### 文件列表页（主界面）
这是应用最复杂的部分，拆分为多个 Hook 和组件：
- **`hooks/service/useOSS.ts`**：文件列表核心数据管理（分页加载、筛选、删除、重命名、下载入口）与 `useOSS` Hook。
- **`hooks/common/useBreadcrumb.ts`**：面包屑导航逻辑，管理当前路径 `fullPath`。
- **`hooks/service/usePreview.ts`**：图片预览弹窗逻辑（配合 `components/Preview.vue`）。
- **`hooks/service/useDownload.ts`**：下载进度与状态（配合 `main-post` 的 `download-progress`）。
- **`hooks/service/useTransfer.ts`**：上传交互与源文件删除策略（配合 `components/fileTransfer/FileUpload.vue`）。
- **`components/FileList.vue`**：文件表格展示组件。
- **`components/Breadcrumb.vue`**：面包屑导航组件。
- **`components/Progress.vue`**：上传/下载进度展示。
- **`components/UploadHistory.vue`**：上传历史抽屉。

### 其他常用组件
- `components/Setting.vue` + `components/setting/*`：设置面板。
- `components/CollectPane.vue`：收藏夹面板。
- `components/TemplateEditor.vue`：复制模板编辑器。
- `components/Compare.vue`：图片对比。

## 7. 模块关系图

```mermaid
graph TD
    UI[App.vue / 文件列表界面] --> UseOSS[useOSS Hook]
    UI --> UseBreadcrumb[useBreadcrumb Hook]

    UseOSS --> API[api/*.ts 的 request()]
    UseBreadcrumb --> API

    API -->|IPC: domain/camelCaseAction| Ctrl[主进程 NestJS Controller<br/>@Controller + @IpcHandle]

    Ctrl --> OSS_Svc[OssService]
    Ctrl --> Acc_Svc[AccountService]
    Ctrl --> Other_Svc[Setting / Collect / Template / History Service]

    OSS_Svc --> Adapter[OSS 适配器<br/>AliOssAdapter（OSS_ADAPTER 注入）]
    Acc_Svc --> Repo[Repository]
    Other_Svc --> Repo

    Adapter --> Cloud[阿里云 OSS]
    Repo --> DB[(SQLite)]
```
