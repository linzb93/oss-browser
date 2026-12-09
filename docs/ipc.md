# IPC 通信协议

本文档记录 `oss-browser` 中渲染进程（前端）与主进程（后端）之间的全部 IPC 通信频道（Channel）、请求参数与响应结构。

后端已重构为 **NestJS 微服务**：使用 `@nestjs/microservices` + `@doubleshot/nest-electron` 的 `ElectronIpcTransport`。每个业务模块的 `*.controller.ts` 上用 `@Controller('domain')` + `@IpcHandle('camelCaseAction')` 声明频道，频道名即 `<domain>/<camelCaseAction>`。

## 0. 约定

### 0.1 频道命名

- 频道名固定为 `domain/camelCaseAction`，例如 `account/getCurrent`、`oss/copyOnlineFile`。
- `domain` 对应 controller 的 `@Controller('xxx')`，`camelCaseAction` 对应方法上的 `@IpcHandle('yyy')`。
- 注意：旧版基于冒号分隔的 `domain:action-kebab` 命名已废弃，不要再用。

### 0.2 请求发起与入参序列化

渲染层统一通过 `packages/frontend/src/utils/request/impl.ts` 的 `request()` 发起调用：

```typescript
const res = await window.ipcRenderer.invoke(channel, JSON.stringify(params));
```

- 由于 Vue 的响应式代理对象不能直接走 Electron 的结构化克隆，`params` 一律先 `JSON.stringify` 成字符串再传。
- 主进程侧由全局管道 `JsonPayloadPipe`（`packages/backend/src/common/pipes/json-payload.pipe.ts`）把字符串还原成普通对象。
- 还原后再交给 `createValidationPipe()`（`packages/backend/src/common/pipes/validation.pipe.ts`）用 `class-validator` 校验 DTO：`whitelist: true` 会剥离 DTO 未声明的字段，校验失败统一抛出 `BadRequestException`。

### 0.3 响应信封

所有 `ipcMain.handle` 的返回值都会被 `ResponseEnvelopeInterceptor`（`packages/backend/src/common/interceptors/response-envelope.interceptor.ts`）包装成统一信封（见 `packages/backend/src/common/envelope.ts`）：

```typescript
interface ResponseEnvelope<T = unknown> {
  /** 状态码：成功 200；参数校验失败 400；其余异常 500 */
  code: number;
  /** 业务数据，失败时为 null */
  result: T;
  /** 失败提示，成功时不返回该字段 */
  message?: string;
}
```

- 成功：`successEnvelope(result)` → `{ code: 200, result }`。
- 失败：`errorEnvelope(error)` → `{ code, result: null, message }`。
  - `HttpException`（如 DTO 校验失败）保留其自带状态码（一般为 `400`）。
  - 其它异常统一 `500`，`message` 为错误信息的字符串形式。
- 渲染层 `request()` 的行为：`code === 200` 时返回 `result`；否则 `Promise.reject(整个信封)`，业务代码从 `message` 取提示。

### 0.4 错误码约定

主进程内部状态码定义在 `packages/backend/src/shared/constants/http.ts`（`HTTP_STATUS`），IPC 信封实际会用到的主要是：

| code | 含义 |
| :--- | :--- |
| `200` | 成功 |
| `400` | 请求参数有误（DTO 校验失败等 `HttpException`） |
| `500` | 其它未预期异常 |

## 1. 账号管理 (Account)

`packages/backend/src/modules/account/account.controller.ts`

| Channel | 描述 | 请求参数 | 响应数据 (`result`) |
| :--- | :--- | :--- | :--- |
| `account/getList` | 获取所有账号 | 无 | `AccountItem[]` |
| `account/getItem` | 获取指定 id 的账号详情 | `{ id: number }` | `AccountItem \| undefined` |
| `account/getCurrent` | 获取当前默认账号 | 无 | `AccountItem`（未设置时为空对象） |
| `account/setCurrent` | 切换当前账号 | `SetCurrentAccountDto`（必填 `id`，其余同 `SaveAccountDto`） | `void` |
| `account/save` | 新增或编辑账号（保存前会用临时凭据校验密钥） | `SaveAccountDto` | `void` |
| `account/getDefaultAppId` | 获取默认账号 id | 无 | `number`（未设置时 `0`） |
| `account/setDefaultAppId` | 设置默认账号 id | `{ id: number }` | `void` |
| `account/remove` | 删除账号（连带清除该账号的 setting/收藏/模板/历史） | `{ id: number }` | `void` |

**数据结构参考**：

```typescript
interface AccountItem {
  id: number;
  platform?: number;
  name?: string;
  domain: string;
  region: string;
  accessKeyId: string;
  accessKeySecret: string;
  bucket: string;
}

// account/save 入参（对应 SaveAccountDto，字段均为可选，缺省时服务层补默认值）
interface SaveAccountDto {
  id?: number;
  platform?: number;
  name?: string;
  domain?: string;
  region?: string;
  accessKeyId?: string;
  accessKeySecret?: string;
  bucket?: string;
}
```

## 2. OSS 操作 (OSS)

`packages/backend/src/modules/oss/oss.controller.ts`

| Channel | 描述 | 请求参数 | 响应数据 (`result`) |
| :--- | :--- | :--- | :--- |
| `oss/getList` | 获取文件列表（支持 prev/next 双向翻页） | `{ prefix: string; pageSize: number; direction: 'reset' \| 'next' \| 'prev' }` | `{ list: FileItem[]; hasNext: boolean; hasPrev: boolean; page: number }` |
| `oss/addDirectory` | 创建目录 | `{ prefix: string; names: string; type?: string }` | `void` |
| `oss/delete` | 删除对象（目录会展开删除其下所有文件） | `{ paths: string }`（逗号分隔的对象 key，目录以 `/` 结尾） | `any`（适配器的删除结果） |
| `oss/getBuckets` | 用给定凭据拉取 bucket 列表 | `{ region?: string; accessKeyId?: string; accessKeySecret?: string; bucket?: string }` | `{ name: string }[]` |
| `oss/download` | 下载单文件、目录或批量文件 | `{ paths: string }`（逗号分隔的对象 key，目录以 `/` 结尾） | `void`（下载在主进程后台执行，进度通过 `download-progress` 推送） |
| `oss/copy` | 记录要复制的对象（供右键菜单「粘贴」使用） | `{ name: string; path: string }` | `void` |
| `oss/rename` | 重命名对象（服务端复制到新 key 后删除旧 key） | `{ source: string; target: string }` | `void` |
| `oss/setCurrentPath` | 上报渲染层当前所在目录 | `{ path: string }` | `void` |
| `oss/upload` | 上传文件 / 目录 | `{ prefix: string; names: string; type?: string }`（`names` 为本地路径，多个用逗号分隔） | `void`（进度通过 `upload-progress` 推送） |
| `oss/copyOnlineFile` | 把在线地址的文件以流的方式上传到指定目录 | `{ prefix: string; url: string; name?: string }`（`name` 为空时用地址里的原文件名） | `void` |

**数据结构参考**：

```typescript
// oss/getList 的列表项（运行期由适配器构造，目录项 type 为 'directory'，size 为 0）
interface FileItem {
  name: string;
  type: string;          // 文件扩展名；目录固定为 'directory'
  size: number;
  lastModified?: string | number;
}
```

> 说明：`oss/getBuckets`、`oss/upload`、`oss/addDirectory` 共用的 `type` 字段由渲染层携带，主进程不依赖它。

## 3. 设置 (Setting)

`packages/backend/src/modules/setting/setting.controller.ts`

| Channel | 描述 | 请求参数 | 响应数据 (`result`) |
| :--- | :--- | :--- | :--- |
| `setting/get` | 获取当前账号的设置（无账号/无记录时返回默认值） | 无 | `SettingInfo` |
| `setting/save` | 保存设置（整份表单提交，字段均可选） | `SaveSettingDto` | `void` |
| `setting/setHome` | 设置默认首页 | `{ path: string }` | `void` |

**数据结构参考**：

```typescript
interface SettingInfo {
  pixel: 1 | 2;                   // 倍率：1 原图，2 两倍图
  previewType: 1 | 2;             // 是否预览图片：1 预览，2 不预览
  copyTemplateId: number;         // 默认复制模板 ID
  copyWorkflowId: number;         // 默认工作流 ID
  homePath: string;               // 默认首页地址
  deleteSourceFile: boolean;      // 上传完成后是否删除源文件
  askDeleteSourceFile: boolean;   // 上传完成后是否询问删除源文件
}

// setting/save 入参（对应 SaveSettingDto，字段均可选）
```

## 4. 收藏夹 (Collect)

`packages/backend/src/modules/collect/collect.controller.ts`

| Channel | 描述 | 请求参数 | 响应数据 (`result`) |
| :--- | :--- | :--- | :--- |
| `collect/getList` | 获取收藏列表（按 `position` 升序） | 无 | `CollectItem[]` |
| `collect/add` | 追加一条收藏 | `{ path: string }` | `void` |
| `collect/set` | 整体覆盖收藏列表（排序/重命名） | `CollectItemDto[]`（`{ id?: number; name?: string; path?: string }[]`） | `void` |

**数据结构参考**：

```typescript
interface CollectItem {
  id: number;
  name: string;
  path: string;
}
```

## 5. 历史记录 (History)

`packages/backend/src/modules/history/history.controller.ts`

| Channel | 描述 | 请求参数 | 响应数据 (`result`) |
| :--- | :--- | :--- | :--- |
| `history/getList` | 分页获取上传历史（按 id 倒序） | `{ pageIndex: number; pageSize: number }` | `{ list: HistoryItem[]; totalCount: number }` |
| `history/remove` | 按 id 删除历史记录 | `number[]` | `void` |

**数据结构参考**：

```typescript
interface HistoryItem {
  id: number;
  path: string;
  createTime: string; // YYYY-MM-DD HH:mm:ss
}
```

## 6. 模板 (Template)

`packages/backend/src/modules/template/template.controller.ts`

| Channel | 描述 | 请求参数 | 响应数据 (`result`) |
| :--- | :--- | :--- | :--- |
| `template/getDetail` | 获取单个模板详情（含 content） | `{ id: number }` | `TemplateItem \| null` |
| `template/getList` | 获取模板列表（不含 content） | 无 | `Omit<TemplateItem, 'content'>[]` |
| `template/add` | 新增模板 | `{ name: string; content: string }` | `void` |
| `template/edit` | 编辑模板 | `{ id: number; name?: string; content?: string }` | `void` |
| `template/remove` | 删除模板 | `{ id: number }` | `void` |
| `template/copy` | 按选中模板生成内容并写入剪贴板（替换 `${width}` `${height}` `${url}`） | `{ width: number; height: number; url: string }` | `void` |

**数据结构参考**：

```typescript
interface TemplateItem {
  id: number;
  name: string;
  content: string;
}
```

## 7. 通用工具 (Util)

`packages/backend/src/modules/util/util.controller.ts`

| Channel | 描述 | 请求参数 | 响应数据 (`result`) |
| :--- | :--- | :--- | :--- |
| `util/copy` | 复制文本到剪贴板 | `{ content: string }` | `void` |
| `util/download` | 按在线地址下载（多个用逗号分隔） | `{ url: string }` | `void`（进度通过 `download-progress` 推送） |
| `util/open` | 打开网页 / 本地路径 / vscode | `{ type: 'path' \| 'web' \| 'vscode'; url: string }`（多个地址用逗号分隔） | `void` |
| `util/removeLocalFiles` | 删除本地源文件（上传完成后按设置删除） | `{ paths: string[] }`（本地绝对路径） | `void` |

## 8. 主进程主动推送（main-post）

主进程通过全局 `WindowService`（`packages/backend/src/modules/window/window.service.ts`）向渲染层单向推送，统一走 `main-post` 频道：

```typescript
// WindowService.postRenderer(eventName, params)
this.win.webContents.send('main-post', { method: eventName, data: params });
```

渲染层在 `packages/frontend/src/utils/index.ts` 中只注册**一个** `main-post` 监听器，收到消息后按 `method` 分发；业务侧用 `handleMainPost(method, cb)` 订阅：

```typescript
handleMainPost('download-progress', applyDownloadProgress);
handleMainPost('upload-progress', ({ type }) => { /* ... */ });
```

> `WindowService.requestRenderer(method, data)` 是反向的「主进程发起、等待渲染层回传」：它发出的 `main-post` 消息额外带 `requestId` 与 `listener: true`，渲染层处理完后通过 `main-post-receive` 回传 `JSON.stringify({ requestId, method, data })`。目前用于右键粘贴时的 `paste-rename` / `paste-confirm` 交互。

### 8.1 download-progress（下载进度）

由 `UtilService`（`packages/backend/src/modules/util/util.service.ts`）通过 `postRenderer('download-progress', payload)` 推送。`oss/download` 与 `util/download` 都共用这套进度。

```typescript
interface DownloadProgressPayload {
  /** downloading：下载中；download-finished：全部结束；download-canceled：用户取消选择保存目录 */
  type: 'downloading' | 'download-finished' | 'download-canceled';
  /** 文件明细，最多 200 条（超过时 truncated 为 true） */
  data: {
    /** OSS 对象 key，用于拼接在线地址 */
    key: string;
    /** 本地保存的相对路径（保留目录结构） */
    path: string;
    /** 总字节数，未知时为 0 */
    size: number;
    /** 已下载字节数 */
    loaded: number;
    /** 0 - 100 */
    progress: number;
    /** 是否已结束（成功或失败） */
    finished: boolean;
    /** 是否下载失败 */
    failed?: boolean;
  }[];
  /** 明细是否被截断 */
  truncated: boolean;
  /** 本地保存目录，未选择时为空串 */
  savedPath: string;
  /** 文件总数 */
  total: number;
  /** 已结束（含失败）数量 */
  finished: number;
  /** 失败数量 */
  failed: number;
  /** 总体进度 0 - 100：按每个文件的完成度取平均，已结束的文件计 100 */
  percent: number;
}
```

说明：

- 下载过程中主进程按 `interval(1000)` 节流推送 `downloading`，全部结束后推送一次 `download-finished`。
- 用户在选择保存目录时取消，推送 `download-canceled`；空目录（展开后没有文件）不发保存目录选择框，直接推送 `download-finished` 且 `data` 为空。
- 单个文件失败（非 200、写盘失败、30s 空闲超时等）只标记 `failed`，不影响其他文件，也不会让整批下载一直挂起。
- 为控制 IPC 序列化开销，每条消息里的 `data` 明细最多 200 条；`total` / `finished` / `failed` / `percent` 始终按全量计算。

### 8.2 upload-progress（上传进度）

由 `OssService`（`packages/backend/src/modules/oss/oss.service.ts`）通过 `postRenderer('upload-progress', payload)` 推送。上传进度并非实时推送，而是用 `interval(2000)` 每 **2 秒**采样一次 `statusList` 推送。

```typescript
interface UploadProgressPayload {
  /** uploading：上传中；upload-finished：全部结束 */
  type: 'uploading' | 'upload-finished';
  data: {
    /** 完整的 OSS 对象路径（prefix + 相对路径） */
    path: string;
    /** 文件总字节数 */
    size: number;
    /** 0 - 100，未知时缺省 */
    progress?: number;
    /** 是否已完成 */
    finished: boolean;
  }[];
}
```

## 9. 扩展指南

新增一个 IPC 接口时，请按 NestJS 的方式操作：

1. **在对应模块的 controller 里加处理函数**：在 `packages/backend/src/modules/<module>/<module>.controller.ts` 里，用 `@IpcHandle('<camelCaseAction>')` 声明方法，频道名即 `<module>/<camelCaseAction>`；方法参数用 `@Payload() dto: XxxDto` 接收。
2. **在 `dto/` 里加校验类**：在 `packages/backend/src/modules/<module>/dto/*.dto.ts` 里用 `class-validator` 装饰器定义请求体（`@IsInt`、`@IsString`、`@IsOptional` 等）。全局 `JsonPayloadPipe` + `createValidationPipe()` 会自动完成 JSON 还原与校验。
3. **在前端 `packages/frontend/src/api/*.ts` 里加调用函数**：用 `request('<module>/<action>', params)` 发起调用，并在 `packages/frontend/src/api/index.ts` 中导出。
4. **同步更新本文档**：在对应章节的表格中补充 Channel / 描述 / 请求参数 / 响应数据。

> 不需要（也不应再）手写 `ipcMain.handle` 或 `response()` 包装：响应信封由全局 `ResponseEnvelopeInterceptor` 统一处理。若需要主进程主动推送，使用 `WindowService.postRenderer(method, payload)`，并在渲染层用 `handleMainPost(method, cb)` 订阅。
