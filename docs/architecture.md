# OSS Browser 架构说明

> 本文档旨在帮助开发者快速理解 `oss-browser` 项目的整体架构、核心模块与扩展方式。
> 当前版本为 pnpm workspace monorepo（`packages/frontend`、`packages/backend`、`packages/shared`），后端已重构为 NestJS 微服务。

## 1. 项目简介

**OSS Browser** 是一个跨平台的 OSS（对象存储服务）可视化管理客户端，基于 Electron 和 Vue 3 开发。它旨在提供类似本地文件管理器的操作体验，支持多账号管理、文件上传下载、目录操作、图片预览等核心功能，并集成了收藏夹、历史记录、自定义复制模板等效率工具。

目前主要适配 Ali OSS，设计上通过 OSS 适配器抽象保留了对其他云厂商的扩展能力。

## 2. 技术栈与运行环境

| 类别          | 技术选型                                      | 说明                                                          |
| :------------ | :-------------------------------------------- | :------------------------------------------------------------ |
| **运行时**    | Electron 42                                   | 跨平台桌面应用框架                                            |
| **前端框架**  | Vue 3 + TypeScript                            | Composition API 风格                                          |
| **UI 组件库** | Element Plus                                  | 配合 SCSS 定制样式                                            |
| **渲染层构建**| Vite 7                                        | `packages/frontend/vite.config.ts`                            |
| **主进程框架**| NestJS 11                                     | `@nestjs/core` + `@nestjs/common`，以微服务方式运行            |
| **IPC 传输**  | `@nestjs/microservices` + `@doubleshot/nest-electron` | `ElectronIpcTransport`，频道由 `@Controller` + `@IpcHandle` 声明 |
| **参数校验**  | class-validator + class-transformer           | 全局 `JsonPayloadPipe` + `ValidationPipe`                     |
| **主进程构建**| Vite 7 + unplugin-swc                         | `vite build --mode main/preload`；swc 生成装饰器元数据        |
| **打包工具**  | electron-builder 26                           | 配置见 `electron-builder.config.ts`（TS 配置）                |
| **本地存储**  | TypeORM + better-sqlite3                      | SQLite 数据库（`<userData>/UserData/data.sqlite`）            |
| **OSS SDK**   | ali-oss                                       | 阿里云 OSS 官方 SDK                                           |
| **共享类型**  | `@oss-browser/shared`                         | 纯 TS 类型/常量包，前后端通过别名直接引用源码                 |
| **包管理**    | pnpm workspace                                | `pnpm-workspace.yaml` 声明 `packages/*`                       |
| **代码规范**  | ESLint 9 (flat)                               | @stylistic + typescript-eslint + eslint-plugin-vue            |
| **测试框架**  | Vitest 4                                      | 每个包各自维护 `vitest.config.ts`                             |

> 说明：渲染层目前没有引入 Vue Router / Pinia，页面由 `App.vue` + `components/` + `hooks/` 组合而成。

## 3. 运行时架构

本项目采用标准的 Electron 双进程架构（外加 preload 桥）：

```mermaid
graph TD
    User[用户] --> Renderer["渲染进程 (packages/frontend, Vue 3)"]
    Renderer -->|"window.ipcRenderer.invoke(channel, JSON)"| Preload["预加载脚本 (preload/index.ts)"]
    Preload -->|contextBridge| Main["主进程 (packages/backend, NestJS)"]

    subgraph "渲染进程 (packages/frontend)"
        VueApp["Vue App / App.vue"]
        Components["Components: FileList, Setting, Preview..."]
        Hooks["Hooks: useOSS, useDownload, useTransfer..."]
        API["API Layer: src/api/*.ts"]
        Request["IPC 封装: src/utils/request"]
    end

    subgraph "预加载 (packages/backend/src/preload)"
        Bridge["contextBridge 暴露 window.ipcRenderer / window.webUtils"]
    end

    subgraph "主进程 (packages/backend/src)"
        MainEntry["入口: main.ts (NestFactory.createMicroservice)"]
        AppModule["根模块: app.module.ts"]
        Controllers["Controllers: @Controller + @IpcHandle"]
        Services["Services / Repositories"]
        Common["公共层: envelope / pipes / interceptors"]
        Infra["数据库引导: database-schema.ts"]
        WindowMenu["window (全局) / menu 模块"]
    end

    Main -->|调用 SDK| Cloud["阿里云 OSS"]
    Main -->|读写文件| LocalFS["本地文件系统 / SQLite"]
```

- **主进程 (Main Process)**：NestJS 应用，负责应用生命周期、窗口管理、本地文件读写、数据库以及 OSS 交互。所有涉及系统级操作（文件、网络、数据库）的逻辑都在这里完成。
- **渲染进程 (Renderer Process)**：Vue 3 应用，负责 UI 展示与用户交互，通过 `window.ipcRenderer` 与主进程通信。
- **预加载脚本 (Preload Script)**：`packages/backend/src/preload/index.ts`，用 `contextBridge` 把 `ipcRenderer`（`on` / `off` / `send` / `invoke`）与 `webUtils.getPathForFile` 暴露给渲染层。

## 4. 目录结构概览

### 4.1 根目录

- `packages/`: 三个 workspace 子包（`frontend` / `backend` / `shared`）
- `scripts/`: 开发与构建脚本（`dev.mjs`、`build-app.mjs`、`after-pack.mjs`、`db-migrate.py`、`db-migrations/` 等）
- `public/`: 应用图标等打包资源（`logo.png` / `logo.ico` / `logo.icns`）
- `docs/`: 项目文档
- `checklist/`: 功能检查清单（文档）
- `release/`: electron-builder 的安装包输出（`release/<version>/`）

### 4.2 主进程（`packages/backend`）

| 目录/文件                          | 说明             | 关键类/函数                                                        |
| :--------------------------------- | :--------------- | :----------------------------------------------------------------- |
| `src/main.ts`                      | 主进程入口       | `NestFactory.createMicroservice` + `ElectronIpcTransport`          |
| `src/app.module.ts`                | 根模块           | 用 `TypeOrmModule.forRootAsync`（`autoLoadEntities`）建立全局数据库连接，并装配 `ElectronModule` 与各业务模块 |
| `src/database-schema.ts`           | 建表引导         | `BASE_SCHEMA_STATEMENTS`、`ensureBaseSchema`、`DatabaseSchemaService` |
| `src/preload/index.ts`             | 预加载脚本入口   | `contextBridge.exposeInMainWorld`                                  |
| `src/common/`                      | 公共层           | `envelope.ts`、`JsonPayloadPipe`、`ValidationPipe`、`ResponseEnvelopeInterceptor` |
| `src/modules/<module>/`            | 业务模块         | `xxx.module.ts` / `xxx.controller.ts` / `xxx.service.ts` / `xxx.repository.ts` / `xxx.entity.ts` / `dto/` |
| `src/modules/oss/`                 | OSS 核心模块     | `OssService`、`adapter/Base.ts`、`adapter/Ali/Impl.ts`、`modules/events/oss.events.ts` |
| `src/modules/oss/clients/ali-oss/` | 阿里云 OSS 客户端 | `AliOssClient`、`AliOssService`、`AliOssModule`                     |
| `src/modules/window/`              | 窗口模块         | `WindowModule`（`@Global()`）、`WindowService`、`create-main-window.ts` |
| `src/modules/menu/`                | 菜单/右键菜单    | `MenuService`、`ContextMenuService`                                |
| `src/shared/constants/`            | 常量             | `path.ts`（产物路径、userData、dev server URL）、`http.ts`          |
| `vite.config.ts`                   | 主进程/预加载构建 | `vite build --mode main && vite build --mode preload`              |
| `dist/main/index.js`               | 主进程产物（ESM） | 根 `package.json` 的 `main` 指向它                                 |
| `dist/preload/index.mjs`           | 预加载产物（CJS 内容） | 由 `create-main-window.ts` 相对 `__dirname` 引用             |

### 4.3 渲染进程（`packages/frontend`）

| 目录/文件              | 说明           | 关键组件/Hook                                              |
| :--------------------- | :------------- | :--------------------------------------------------------- |
| `index.html`           | 页面模板       | 含 CSP meta 与 `/src/main.ts` 入口                          |
| `src/main.ts`          | Vue 入口       | `createApp` + `ElementPlus`（中文 locale）                  |
| `src/App.vue`          | 应用主界面     | 文件列表、面包屑、上传下载进度、右键菜单事件                |
| `src/components/`      | UI 组件        | `FileList.vue`、`Setting.vue`、`Preview.vue`、`Progress.vue` 等 |
| `src/hooks/`           | 组合式逻辑     | `useOSS`、`useDownload`、`useTransfer`、`useAccount`、`useSetting` 等 |
| `src/api/`             | IPC 调用封装   | `account.ts`、`oss.ts`、`setting.ts`、`template.ts` 等      |
| `src/utils/request/`   | 请求层         | `impl.ts` 的 `request()` / `request.send()`                 |
| `src/utils/index.ts`   | 主进程推送分发 | `handleMainPost`（按 method 分发 `main-post`）              |
| `vite.config.ts`       | 构建配置       | dev server `127.0.0.1:3344`、静态库 CDN 化                  |
| `dist/`                | 渲染进程产物   | `dist/index.html` + `dist/lib`（vue / element-plus）        |

### 4.4 共享包（`packages/shared`）

- `src/index.ts`: 统一导出入口。
- `src/types/`: 前后端共用的数据类型（`account`、`oss`、`setting`、`template`、`history`、`collect`、`common`）。
- 前端与后端都通过别名 `@oss-browser/shared` 直接指向 `packages/shared/src/index.ts`，无需先构建。

## 5. 核心文档索引

为了保持文档清晰，详细的设计说明已拆分为以下文档：

- **[IPC 通信协议 (ipc.md)](./ipc.md)**：详细列出了前端与主进程通信的所有频道 (Channel)、参数及返回结构。**新增 API 时请更新此文档。**
- **[模块详细设计 (modules.md)](./modules.md)**：深入讲解 OSS、账号、设置等核心模块的内部实现逻辑与数据流。
- **[开发与扩展指南 (guide.md)](./guide.md)**：手把手教你如何新增一个功能、调试技巧以及打包发布流程。
- **[构建与工具链 (build.md)](./build.md)**：Vite / electron-builder / ESLint / Vitest 的配置说明、产物目录约定与调试方式。

## 6. 快速开始

### 安装依赖

```bash
pnpm install
```

### 启动开发环境

```bash
pnpm dev
```

该命令执行 `scripts/dev.mjs`：先启动 `packages/frontend` 的 Vite dev server（http://127.0.0.1:3344），
再构建一次 `packages/backend`（main + preload），最后用 Electron 加载 `VITE_DEV_SERVER_URL`。
主进程代码改动后需要重新执行 `pnpm dev`。

### 构建应用

```bash
pnpm build          # 完整构建：shared → frontend → backend → 安装包
pnpm build:shared   # 只构建共享包
pnpm build:frontend # 只构建渲染进程（packages/frontend/dist）
pnpm build:backend  # 只构建主进程与预加载脚本（packages/backend/dist）
pnpm build:app      # 不重新构建代码，直接用已有产物生成当前平台的安装包
```

`build` / `build:app` 不区分 Windows 与 macOS：electron-builder 会按当前操作系统生成对应安装包，
输出到 `release/<version>/`。完整的工具链说明见 [build.md](./build.md)。

## 7. 约定与最佳实践

1.  **IPC 通信封装**：前端不要直接调用 `window.ipcRenderer.invoke`，统一在 `packages/frontend/src/api/*.ts` 里用 `request()` 封装强类型函数；频道命名与参数约定见 [ipc.md](./ipc.md)。
2.  **业务逻辑分离**：Vue 组件 (`.vue`) 专注于 UI 展示，复杂业务逻辑（如文件筛选、状态管理）抽离到 `packages/frontend/src/hooks/` 下的 Composition API 函数中。
3.  **主进程分层**：遵循 `Controller` → `Service` → `Repository/Adapter` 的分层，Controller 只负责声明频道与参数，业务逻辑放在 Service，数据访问放在 Repository 或 OSS 适配器。
4.  **IPC 注册方式**：频道由 `@Controller('domain')` + `@IpcHandle('camelCaseAction')` 声明，由 `ElectronIpcTransport` 自动注册，不需要手写 `ipcMain.handle`。
5.  **类型安全**：前后端共享的类型放在 `packages/shared/src/types/`，通过 `@oss-browser/shared` 引用，避免两边各写一份。
