# 开发与扩展指南

本文档将手把手指导你如何进行日常开发、调试、新增功能以及构建发布。

## 1. 环境准备

### 1.1 系统要求

- Node.js: >= 22.13（`typeorm` 要求；`.nvmrc` 里是 22）
- 包管理器: pnpm（仓库带 `pnpm-lock.yaml` 与 `pnpm-workspace.yaml`，`packageManager` 为 `pnpm@11.18.0`）
- 操作系统: macOS (推荐), Windows

### 1.2 安装依赖

在项目根目录下执行：

```bash
pnpm install
```

`postinstall` 会执行 `electron-builder install-app-deps`，为 Electron 重建 `better-sqlite3` 等原生模块。

### 1.3 启动开发服务器

```bash
pnpm dev
```

该命令执行 `scripts/dev.mjs`，会依次：

- 启动渲染进程的 Vite dev server（http://127.0.0.1:3344，`packages/frontend/vite.config.ts` 里固定了 `host` / `port` 并开启 `strictPort`）
- 构建一次后端（`pnpm build:backend`，产物在 `packages/backend/dist/main` 与 `packages/backend/dist/preload`）
- 拉起 Electron，并通过环境变量 `VITE_DEV_SERVER_URL` 让主进程加载 dev server 的页面

主进程 / 预加载脚本的改动默认需要重启应用：改完后重新执行 `pnpm dev`。

## 2. 调试技巧

### 2.1 主进程调试

- 仓库当前没有内置的 `dev:debug` 脚本，`pnpm dev` 只构建一次后端。需要调试主进程时，可先 `pnpm build:backend`，
  再用 Electron 附加 inspector 启动，例如 `electron --inspect=5858 .`，然后在 VS Code 里 attach 到 5858 端口。
- 也可以直接在终端观察日志，主进程的 `console.log` 会输出到启动它的终端。
- 注意：`.vscode/launch.json` 与 `.vscode/tasks.json` 里的 “Debug App” 仍指向旧的 `dev:debug` 任务，
  尚未随 monorepo 重构更新，暂时不要依赖它。

### 2.2 渲染进程调试

- Electron 窗口内按 `F12` 或 `Cmd+Option+I` (macOS) 打开 DevTools。
- 开发模式下 Vite 提供 HMR，改 `.vue` / `.ts` 会即时生效（主进程代码除外）。
- `request()` 会打印每次 IPC 的频道、参数与返回结果（折叠的 console group），排查通信问题很方便。

## 3. 如何新增一个功能

以仓库里已实现的 **「文件重命名」（`oss/rename`）** 为例，完整链路如下，可作为新增功能的模板。

### 第一步：后端（主进程）

1.  **定义/确认 DTO**：在 `packages/backend/src/modules/oss/dto/oss-request.dto.ts` 里用 `class-validator` 声明入参。

    ```typescript
    // packages/backend/src/modules/oss/dto/oss-request.dto.ts
    export class RenameFileDto {
        @IsString({ message: '源路径必须是字符串' })
        source!: string;

        @IsString({ message: '目标路径必须是字符串' })
        target!: string;
    }
    ```

2.  **在 Controller 上声明频道**：在 `packages/backend/src/modules/oss/oss.controller.ts` 里加 `@IpcHandle`，频道名即 `oss/rename`。

    ```typescript
    // packages/backend/src/modules/oss/oss.controller.ts
    @IpcHandle('rename')
    async rename(@Payload() dto: RenameFileDto): Promise<void> {
        await this.ossService.renameFile(dto.source, dto.target);
    }
    ```

3.  **实现业务逻辑**：在 `packages/backend/src/modules/oss/oss.service.ts` 中补方法，必要时下沉到适配器
    `packages/backend/src/modules/oss/adapter/Ali/Impl.ts`（OSS 没有原生重命名，适配器用 copy + delete 实现）。

    > 不需要手写 `ipcMain.handle`，也不需要 `response()` 包装：`ElectronIpcTransport` 会自动注册频道，
    > 返回值与异常由全局 `ResponseEnvelopeInterceptor` 统一包成 `{ code, result, message }`。

### 第二步：前端（渲染进程）

1.  **封装 API**：在 `packages/frontend/src/api/oss.ts` 中添加函数。

    ```typescript
    // packages/frontend/src/api/oss.ts
    export const renameFile = (params: { source: string; target: string }): Promise<void> => {
        return request('oss/rename', params, { showLoading: true });
    };
    ```

2.  **编写 Hook / 调用**：在 `packages/frontend/src/hooks/service/useOSS.ts`（或相关 hook）中调用 API。

    ```typescript
    const doRename = async (item: TableItem) => {
        const { value } = await ElMessageBox.prompt('请输入新文件名', '重命名', { inputValue: item.name });
        if (!value) return;
        await renameFile({ source: item.path, target: /* 新 key */ '' });
        ElMessage.success('重命名成功');
        getOSSList('reset'); // 刷新列表
    };
    ```

3.  **UI 绑定**：在 `packages/frontend/src/components/FileList.vue` 的右键菜单或操作栏中绑定该逻辑。

### 第三步：更新文档

- 在 [ipc.md](./ipc.md) 的对应章节表格中补充该频道（Channel / 描述 / 请求参数 / 响应数据）。

## 4. 构建与发布

### 4.1 构建生产包

```bash
pnpm build          # 完整构建：shared → frontend → backend → 安装包
pnpm build:shared   # 只构建共享包
pnpm build:frontend # 只构建渲染进程（packages/frontend/dist）
pnpm build:backend  # 只构建主进程与预加载脚本（packages/backend/dist）
pnpm build:app      # 不重新构建代码，直接用已有产物生成当前平台的安装包
pnpm report         # 构建渲染进程并生成体积分析报告 stats.renderer.html
```

- `build:shared` / `build:frontend` / `build:backend` 分别执行各子包的 `build` 脚本（`npm run build --prefix packages/xxx`）。
- `build:app` 的入口是 `scripts/build-app.mjs`，内部调用 electron-builder（配置见 `electron-builder.config.ts`），
  不指定 `--win` / `--mac`，会按当前操作系统生成安装包（Windows `.exe` / macOS `.dmg` / Linux `.AppImage`），
  输出目录为 `release/<version>/`。

### 4.2 常见构建问题

- **依赖缺失**: 确保 `dependencies` 中包含了所有运行时需要的包（如 `ali-oss`, `fs-extra`），`devDependencies` 仅包含构建工具。
- **静态资源丢失**: 渲染层产物是 `packages/frontend/dist`，其中 `dist/lib` 由 `scripts/lib` 复制而来；图标等打包资源在仓库根目录 `public/`。
- **原生模块**: `better-sqlite3` 是原生模块，需要按 Electron ABI 重建：`pnpm rebuild:electron`（或重新 `pnpm install`）。
- **preload 不生效**: 预加载脚本必须保持「CommonJS 内容 + `index.mjs` 文件名」这一形态（沙箱限制 + `create-main-window.ts` 的引用路径），
  对应 `packages/backend/vite.config.ts` 中 preload 的 `format: 'cjs'` 与 `entryFileNames`，不要随意改动。
- **下载 Electron / 打包工具很慢**: 镜像配置在根 `package.json#config`（npm 安装阶段）与 `electron-builder.config.ts`（打包阶段）。

## 5. 代码规范

- **工具**: 统一由 ESLint 负责（配置见 `eslint.config.js`）。`pnpm lint` 检查（dpdm 循环依赖 + ESLint）、
  `pnpm lint:fix` 自动修复、`pnpm check` 做类型检查 + 自动修复；提交时 husky 会执行 `pnpm check`。
  缩进为 **4 空格 + 分号**。
- **命名**:
    - 文件夹/文件：小驼峰 (camelCase) 或 kebab-case，Vue 组件推荐大驼峰 (PascalCase)。
    - 变量/函数：小驼峰 (camelCase)。
    - 常量：全大写下划线 (UPPER_CASE)。
- **注释**:
    - 核心逻辑必须写注释。
    - 接口方法使用 JSDoc 风格注释。
- **Git 提交**:
    - 遵循 Conventional Commits 规范 (e.g., `feat: add rename function`, `fix: bug in upload`)，由 commitlint 校验（`commitlint.config.js`）。

## 6. 常见问题 (FAQ)

- **Q: 为什么修改了主进程代码没生效？**
    - A: `pnpm dev` 只在启动时构建一次主进程与预加载脚本，改动后需要重新执行 `pnpm dev`。

- **Q: 构建 / 调试相关的问题该看哪份文档？**
    - A: 见 [build.md](./build.md)：Vite / electron-builder 的配置要点、产物目录约定、开发地址注入与调试方式都在那里。

- **Q: 前端请求 IPC 报错 "No handler registered for ..."？**
    - A: 检查对应模块的 controller 是否有 `@Controller('domain')` 与该方法的 `@IpcHandle('camelCaseAction')`，
      并且前端调用的频道名与 `domain/camelCaseAction` 完全一致（注意大小写）。

- **Q: 为什么包管理使用 pnpm 而不是 npm？**
    - A: 这是 pnpm workspace monorepo，`pnpm-workspace.yaml` 声明了 `packages/*`，并开启了 `linkWorkspacePackages`
      让根包能链接到工作区内的 `@oss-browser/backend`。根 `package.json` 的脚本内部仍用 `npm run --prefix packages/xxx`
      调用子包脚本，所以两种命令都能看到。

- **Q: 为何将前端逻辑大量封装成 hooks 调用？**
    - A: 因为文件列表页面逻辑比较复杂，直接在组件中调用会导致维护困难。封装成 hooks 可以方便修改，同时也方便测试。
