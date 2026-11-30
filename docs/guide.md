# 开发与扩展指南

本文档将手把手指导你如何进行日常开发、调试、新增功能以及构建发布。

## 1. 环境准备

### 1.1 系统要求

- Node.js: >= 22.13（`typeorm` 要求；推荐使用 `.nvmrc` 里的 22）
- 包管理器: npm（仓库同时也带有 pnpm 配置）
- 操作系统: macOS (推荐), Windows

### 1.2 安装依赖

在项目根目录下执行：

```bash
npm install
```

### 1.3 启动开发服务器

```bash
npm run dev
```

此命令由 electron-vite 驱动（配置见 `electron.vite.config.ts`），会依次：

- 构建主进程（`dist-electron/main/index.js`）与预加载脚本（`dist-electron/preload/index.mjs`）
- 启动渲染进程开发服务器 (http://127.0.0.1:3344)，并把地址通过 `VITE_DEV_SERVER_URL` 传给主进程
- 拉起 Electron 窗口

主进程 / 预加载脚本的改动默认需要重启应用；使用 `npm run dev:debug`（带 `--watch`）会在文件变化后自动重建并重启。

## 2. 调试技巧

### 2.1 主进程调试

- 先执行 `npm run dev:debug`（即 `electron-vite dev --watch --inspect=5858 --remoteDebuggingPort=9229`）。
- 在 VS Code 中按 F5 选择 **Debug App**：会自动启动上一步的开发环境，并附加主进程（端口 5858）与渲染进程（端口 9229）调试器，配置见 `.vscode/launch.json` 与 `.vscode/tasks.json`。
- 或者直接在终端输出日志，Electron 控制台会显示主进程的 `console.log`。

### 2.2 渲染进程调试

- Electron 窗口默认开启开发者工具 (DevTools)。
- 按 `F12` 或 `Cmd+Option+I` (macOS) 打开控制台。
- 支持 Vue Devtools 插件（需手动配置加载或在 Electron 中安装）。

## 3. 如何新增一个功能

假设我们要新增一个 **"文件重命名"** 功能，步骤如下：

### 第一步：后端 (主进程)

1.  **定义接口**: 在 `electron/main/modules/oss/oss.service.ts` 中添加 `renameFile` 方法。
    ```typescript
    // electron/main/modules/oss/oss.service.ts
    export async function renameFile(oldPath: string, newPath: string) {
        // 调用 OSS SDK 实现重命名 (通常是 copy + delete)
        await currentApp.copy(oldPath, newPath);
        await currentApp.delete(oldPath);
    }
    ```
2.  **注册 IPC**: 在 `electron/main/modules/oss/oss.controller.ts` 中添加调用逻辑，并在 `electron/main/router.ts` 中注册路由。
    ```typescript
    // electron/main/router.ts
    ipcMain.handle('oss-rename', (_, { oldPath, newPath }) => {
        return response(async () => await ossController.renameFile(oldPath, newPath));
    });
    ```

### 第二步：前端 (渲染进程)

1.  **封装 API**: 在 `src/views/fileList/api.ts` 中添加函数。
    ```typescript
    // src/views/fileList/api.ts
    export function renameFile(data: { oldPath: string; newPath: string }) {
        return request('oss-rename', data);
    }
    ```
2.  **编写 Hook**: 在 `src/views/fileList/hooks/useOss.ts` (或新建 hook) 中调用 API。
    ```typescript
    const doRename = async (item: FileItem) => {
        const newName = await ElMessageBox.prompt('请输入新文件名', '重命名', { inputValue: item.name });
        if (newName.value) {
            await api.renameFile({ oldPath: item.path, newPath: ... });
            ElMessage.success('重命名成功');
            refreshList(); // 刷新列表
        }
    };
    ```
3.  **UI 绑定**: 在 `src/views/fileList/components/FileList.vue` 的右键菜单或操作栏中绑定 `doRename` 事件。

### 第三步：更新文档

- 在 `docs/ipc.md` 中添加 `oss-rename` 接口说明。

## 4. 构建与发布

### 4.1 构建生产包

```bash
npm run build        # 完整构建（主进程 + 渲染进程）并生成当前平台的安装包
npm run build:ui     # 只构建渲染进程
npm run build:main   # 只构建主进程与预加载脚本
npm run build:app    # 不重新构建代码，直接用已有产物生成当前平台的安装包
```

`build` / `build:ui` / `build:main` 由 electron-vite 构建（`scripts/build.mjs` 负责裁剪构建目标）；
`build` 和 `build:app` 还会调用 electron-builder（配置见 `electron-builder.config.ts`）。
electron-builder 不指定 `--win` / `--mac`，会按当前操作系统生成安装包（Windows `.exe` / macOS `.dmg`），
输出目录为 `release/<version>/`。需要分析打包体积时使用 `npm run report`。

### 4.2 常见构建问题

- **依赖缺失**: 确保 `dependencies` 中包含了所有运行时需要的包（如 `ali-oss`, `fs-extra`），`devDependencies` 仅包含构建工具。
- **静态资源丢失**: 检查 `public/` 目录下的资源引用路径是否正确（`public/` 会被拷贝到 `dist/`）。
- **原生模块**: 如果使用了 C++ 编写的原生模块，可能需要 `electron-rebuild`。
- **preload 不生效**: 预加载脚本必须保持「CommonJS 内容 + `index.mjs` 文件名」这一形态（沙箱限制 + `lifecycle.ts` 的引用路径），
  对应 `electron.vite.config.ts` 中 preload 的 `format: 'cjs'` 与 `entryFileNames`，不要随意改动。
- **下载 Electron / 打包工具很慢**: 镜像配置在 `package.json#config`（npm 安装阶段）与 `electron-builder.config.ts`（打包阶段）。

## 5. 代码规范

- **工具**: 统一由 ESLint 负责（配置见 `eslint.config.js`）。`npm run lint` 检查、`npm run lint:fix` 自动修复、
  `npm run check` 做类型检查 + 自动修复；提交时 husky 会执行 `npm run check` 与循环依赖检查。缩进为 **4 空格 + 分号**。
- **命名**:
    - 文件夹/文件：小驼峰 (camelCase) 或 kebab-case，Vue 组件推荐大驼峰 (PascalCase)。
    - 变量/函数：小驼峰 (camelCase)。
    - 常量：全大写下划线 (UPPER_CASE)。
- **注释**:
    - 核心逻辑必须写注释。
    - 接口方法使用 JSDoc 风格注释。
- **Git 提交**:
    - 遵循 Conventional Commits 规范 (e.g., `feat: add rename function`, `fix: bug in upload`)，由 commitlint 校验。
    - 发版（版本号 + CHANGELOG）使用 `npm run release`（standard-version）。

## 6. 常见问题 (FAQ)

- **Q: 为什么修改了主进程代码没生效？**
    - A: 默认的 `npm run dev` 只在启动时构建一次主进程与预加载脚本，改动后需要重启应用；用 `npm run dev:debug`（带 `--watch`）会在变化后自动重建并重启 Electron。

- **Q: 构建 / 调试相关的问题该看哪份文档？**
    - A: 见 [build.md](./build.md)：electron-vite / electron-builder 的配置要点、产物目录约定、开发地址注入与调试方式都在那里。

- **Q: 前端请求 IPC 报错 "No handler registered for..."？**
    - A: 检查 `electron/main/router.ts` 中是否真的注册了该 channel，拼写是否一致。

- **Q: 为什么包管理使用npm而不是pnpm？**
    - A: 因为 pnpm 存在一些已知问题，如在 Electron 中使用时可能会导致依赖解析错误。npm 是 Node.js 官方推荐的包管理器，使用起来更加稳定。
- **Q: 为何将前端逻辑大量封装成hooks调用？**
    - A: 因为文件列表页面逻辑比较复杂，直接在组件中调用会导致维护困难。封装成 hooks 可以方便修改，同时也方便测试。
