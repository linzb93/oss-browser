# 构建与工具链说明

> 本文档说明本项目当前的构建体系。项目是 pnpm workspace monorepo（`packages/frontend`、`packages/backend`、`packages/shared`），
> 渲染层与主进程各自用 Vite 构建，打包统一交给 electron-builder。
> 保留了本项目自身的约定：**pnpm** 作为包管理器、**sass + Element Plus** 的样式方案（因此没有引入 postcss / tailwind）。

## 1. 工具链总览

| 用途             | 工具                              | 配置文件                                   |
| :--------------- | :-------------------------------- | :----------------------------------------- |
| 渲染进程构建     | Vite 7                            | `packages/frontend/vite.config.ts`         |
| 主进程 / 预加载构建 | Vite 7 + unplugin-swc          | `packages/backend/vite.config.ts`          |
| 共享包构建       | Vite 7 + tsc                      | `packages/shared/vite.config.ts`           |
| 打包安装包       | electron-builder 26（TS 配置）    | `electron-builder.config.ts`               |
| 类型检查         | vue-tsc（前端）/ tsc（后端、共享）| 各包 `tsconfig.json`                       |
| 代码规范         | ESLint 9（flat config）           | `eslint.config.js`                         |
| 循环依赖检查     | dpdm                              | 根 `package.json` 中的 scripts             |
| 单元测试         | Vitest 4                          | `packages/frontend/vitest.config.ts`、`packages/backend/vitest.config.ts` |
| 提交规范         | husky 9 + commitlint              | `commitlint.config.js`、`.husky/`          |
| 打包体积分析     | rollup-plugin-visualizer          | `packages/frontend/vite.config.ts`（`report` 模式） |
| 数据库迁移       | Python 脚本 + 执行器              | `scripts/db-migrations/`、`scripts/db-migrate.py` |

## 2. 常用命令

```bash
pnpm install          # 安装依赖（postinstall 会为 Electron 重建原生模块）
pnpm dev              # 启动开发环境（渲染进程 dev server + 构建后端 + Electron）

pnpm build            # 完整构建：shared → frontend → backend → 安装包
pnpm build:shared     # 只构建共享包（packages/shared/dist）
pnpm build:frontend   # 只构建渲染进程（packages/frontend/dist）
pnpm build:backend    # 只构建主进程与预加载脚本（packages/backend/dist）
pnpm build:app        # 不重新构建代码，直接用已有产物生成当前平台的安装包
pnpm report           # 构建渲染进程并生成体积分析报告 stats.renderer.html

pnpm typecheck        # 三个包分别执行 typecheck
pnpm tsc              # 等价于 typecheck
pnpm lint             # dpdm 循环依赖检查 + eslint
pnpm lint:fix         # eslint --fix（全量，带 --cache）
pnpm lint:staged      # 只对暂存文件跑 eslint --fix（pre-commit 会执行）
pnpm check            # typecheck + eslint --fix（全量，提交前手动自检用）
pnpm test             # 前端 + 后端各跑一次 vitest run
pnpm rebuild:electron # electron-builder install-app-deps（重建原生模块）
```

各子包脚本分别位于 `packages/frontend/package.json`、`packages/backend/package.json`、`packages/shared/package.json`；
根脚本通过 `npm run <script> --prefix packages/xxx` 调用它们。

`build:app` 实际入口是 `scripts/build-app.mjs`。electron-builder 26 会以 info 级别输出一条
`duplicate dependency references dependencies=[...]`，列出依赖树里被去重合并的 package id；依赖多时这一行会
很长，但只是去重信息。包装脚本把它折叠成一行汇总，其余日志原样输出；需要查看完整列表时执行：

```bash
BUILD_APP_VERBOSE=1 pnpm build:app
# 或
pnpm build:app -- --verbose
```

## 3. 产物目录（**不要改动**）

```
├─┬ packages/backend/dist
│ ├─┬ main
│ │ └── index.js    > Electron 主进程（根 package.json#main）
│ └─┬ preload
│   └── index.mjs   > 预加载脚本（CJS 内容 + .mjs 文件名）
├─┬ packages/frontend/dist
│ ├── index.html    > 渲染进程
│ └─┬ lib           > 缓存的 vue / element-plus（构建后从 scripts/lib 复制）
│   ├── vue.runtime.global.prod.js
│   └── element-plus.full.js
└─ release/<version>/ > electron-builder 的安装包输出
```

这些路径被代码硬编码引用，因此各 `vite.config.ts` 里的 `outDir` 必须保持上面的结构：

- `packages/backend/src/shared/constants/path.ts`：`__dirname = packages/backend/dist/main`、
  `MAIN_DIST = packages/backend/dist`、`RENDERER_DIST = packages/frontend/dist`、`dbPath = <userData>/UserData/data.sqlite`
- `packages/backend/src/modules/window/create-main-window.ts`：`preload = join(__dirname, '../preload/index.mjs')`
- 根 `package.json`：`"main": "packages/backend/dist/main/index.js"`

## 4. 三个进程的构建要点

### 4.1 主进程（main）

- 入口：`packages/backend/src/main.ts`，产物：`packages/backend/dist/main/index.js`
- 构建命令：`vite build --mode main`；因为根 `package.json` 是 `"type": "module"`，输出 **ESM**（Electron ≥ 28 支持）
- **必须配 `unplugin-swc`**：NestJS 的依赖注入依赖 `emitDecoratorMetadata` 产出的 `design:paramtypes`，
  而 Vite 内置的 esbuild 不支持它，因此 `packages/backend/vite.config.ts` 用 swc 接管 TS 转换
  （`legacyDecorator: true`、`decoratorMetadata: true`、`useDefineForClassFields: false`）
- 第三方依赖保持 external（`dependencies` 中除 `@oss-browser/shared` 外的包），运行时从 `node_modules` 加载；
  electron-builder 会自动把 `dependencies` 收集进安装包
- `define: { 'process.env': 'process.env' }`：Vite 默认会把 `process.env` 整体替换成 `{}`，导致
  `process.env.VITE_DEV_SERVER_URL` 在产物里恒为 undefined，这里显式保留
- 主进程使用 Node >= 22.13（`typeorm` 要求）；原生模块 `better-sqlite3` 按 Electron ABI 安装

#### 4.1.1 原生模块 better-sqlite3

- `better-sqlite3` 是原生模块，Node 与 Electron 的 ABI 不同，必须为 Electron 重新构建/下载预编译包：
  - 根 `package.json` 的 `postinstall` 会执行 `electron-builder install-app-deps`；
  - 手动重建：`pnpm rebuild:electron`。
- 打包时必须把 `.node` 解包：`electron-builder.config.ts` 已配置
  `asarUnpack: ['**/node_modules/better-sqlite3/**']`。
- 验证安装包时确认存在：
  `Contents/Resources/app.asar.unpacked/node_modules/better-sqlite3/build/Release/better_sqlite3.node`。
- pnpm 用户需要在 `pnpm-workspace.yaml` 的 `allowBuilds` 中允许 `better-sqlite3`（已配置）。
- 数据库文件位于 `<userData>/UserData/data.sqlite`；TypeORM 以 `synchronize: false` 运行，
  启动时由 `DatabaseSchemaService` 在 `onModuleInit` 阶段执行 `src/database-schema.ts` 的
  `ensureBaseSchema`（全部是 `IF NOT EXISTS`，重复执行安全）。
- 表结构变更走 `scripts/db-migrations/` 下的 Python 脚本，由 `scripts/db-migrate.py` 执行，
  执行记录写在数据库的 `_schema_migrations` 表；`git pull` 后由 husky 的 `post-merge` 钩子自动补跑新增脚本。

### 4.2 预加载脚本（preload）

- 入口：`packages/backend/src/preload/index.ts`，产物：`packages/backend/dist/preload/index.mjs`
- 构建命令：`vite build --mode preload`
- **内容是 CommonJS，文件名是 `.mjs`**：
    - 渲染进程使用 Electron 默认的沙箱（`create-main-window.ts` 没有设置 `sandbox: false`），Electron 要求沙箱化的
      preload 必须是 CommonJS、只能 `require` Electron 内置模块，因此这里固定 `format: 'cjs'` 并只把
      `electron` 与 Node 内置模块设为 external
    - 文件名必须叫 `index.mjs`，因为 `create-main-window.ts` 就是这么引用的。沙箱 preload 按**内容**而不是扩展名执行，
      所以「CJS 内容 + .mjs 文件名」可以正常工作
- 后续如果想改成标准写法（`index.cjs`），需要同时修改 `packages/backend/src/modules/window/create-main-window.ts` 的引用路径

### 4.3 渲染进程（renderer）

- 项目根：`packages/frontend`（`index.html` 与 `src/` 都在这里），`base: './'` 以便 Electron 用 `file://` 加载
- 产物：`packages/frontend/dist/`；`public/` 目录不存在于该包，打包图标等资源放在仓库根目录 `public/`
- 插件：`@vitejs/plugin-vue`；模板/脚本用 `@` 别名指向 `src`，`@oss-browser/shared` 指向
  `packages/shared/src/index.ts`（与各 `tsconfig.json` 的 `paths` 一致）
- dev server 固定 `127.0.0.1:3344` 并开启 `strictPort`

#### 4.3.1 缓存 Vue / Element Plus

Vue 和 Element Plus 体积大且几乎不随业务代码变动，因此**不参与每次渲染进程打包**：

- 两份 UMD 文件放在 `scripts/lib/`（`vue.runtime.global.prod.js`、`element-plus.full.js`）；
  Vue 使用 runtime-only 生产构建，仓库没有运行时模板编译，SFC 模板在构建阶段已由 `@vitejs/plugin-vue` 编译
- 构建时 `vite-plugin-cdn-import` 把 `vue`、`element-plus` external 成全局变量 `Vue`、`ElementPlus`，
  并往 `dist/index.html` 注入指向 `./lib/...` 的 `<script>`；`crossorigin` 已按 Electron 的 `file://` 场景处理，
  且脚本注入在 `</head>` 前，确保 `index.html` 里的 CSP meta 先生效
- 构建结束后由 `packages/frontend/vite.config.ts` 里的 `staticLibsPlugin` 把这两个文件复制到 `dist/lib/`，
  供 electron-builder 一并打进安装包
- 只有生产构建（`vite build`）才启用；`pnpm dev` 仍由 Vite 正常预构建 Vue / Element Plus，热更新不受影响
- 升级这两个库时，直接替换 `scripts/lib/` 下的文件即可，无需改配置；文件名如需变化，同步修改
  `packages/frontend/vite.config.ts` 里的 `STATIC_LIBS`

> 这里缓存的只是 JS：Element Plus 的 CSS 仍由 `packages/frontend/src/main.ts` 的
> `import 'element-plus/dist/index.css'` 打进 `dist/assets`。如果以后连 CSS 也要缓存，需要再放一份 `index.css`
> 并把引入方式改成 `<link>`。

## 5. 开发模式下的地址注入

主进程判断是否处于开发模式的方式是读取环境变量：

```ts
// packages/backend/src/shared/constants/path.ts
export const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;
```

`scripts/dev.mjs` 在启动 Electron 时显式注入这个变量：

```js
const DEV_SERVER_URL = 'http://127.0.0.1:3344/';
spawn(electronBin, [ROOT], {
    env: { ...process.env, VITE_DEV_SERVER_URL: DEV_SERVER_URL },
});
```

`create-main-window.ts` 据此决定加载方式：有 `VITE_DEV_SERVER_URL` 时 `loadURL`，否则
`loadFile(join(RENDERER_DIST, 'index.html'))`。渲染进程 dev server 固定使用 `127.0.0.1:3344` 并开启
`strictPort`，保证地址不会漂移。

## 6. 调试

- 渲染进程：窗口内按 `F12` 打开 DevTools；开发模式有 Vite HMR。
- 主进程：`pnpm dev` 只构建一次后端，不提供 watch。需要断点调试时先 `pnpm build:backend`，再用
  `electron --inspect=5858 .` 启动并 attach 调试器；日常排查直接看终端里的 `console.log` 即可。
- 注意：`.vscode/launch.json` / `.vscode/tasks.json` 里的 “Debug App” 仍指向已不存在的 `dev:debug` 任务，
  尚未随 monorepo 重构更新，暂时不要依赖它。

## 7. 代码规范与提交

- 规范由 `eslint.config.js`（ESLint 9 flat config）统一负责，不使用 prettier（格式化规则由
  `@stylistic/*` 承担），缩进保持 **4 空格 + 分号**，与仓库现有代码一致
- `eslint.config.js` 里 `projectService` 刻意关闭：当前只启用 `flat/recommended` 这类语法级规则，
  不需要 TypeScript 类型信息，而开启后每次 lint 会为文件所属 tsconfig 建 program（单文件约 +5s、
  全量约 +12s）。将来启用 `recommendedTypeChecked` 时再打开
- `.vue` 的排版类规则（`vue/html-indent`、`vue/max-attributes-per-line`、`vue/block-order` 等）被显式关闭，
  因为现有组件是「template 在前 + 4 空格 + 单行多属性」的手写风格，开启后会让 `eslint --fix` 大面积重排模板
- 渲染层有 `no-restricted-imports` 规则：`packages/frontend/src/**` 不允许直接 import `electron`，
  必须通过 `request` 层调用 IPC
- 提交信息由 commitlint 校验（`feat: xxx` / `fix: xxx`，配置见 `commitlint.config.js`）
- husky 钩子（按「提交要快、推送要全」拆开）：
    - `pre-commit`：`npx --no -- lint-staged`，只对暂存文件执行 `eslint --fix --cache`
      （配置见 `.lintstagedrc.json`），通常 2~3s
    - `pre-push`：`npm run typecheck`，类型检查是整工程级的、无法按文件增量，放在推送前跑一次（约 20s）
    - `commit-msg`：commitlint
    - `post-merge`：`python scripts/db-migrate.py`（补跑新增的数据库迁移脚本，失败只提示不阻断）

## 8. 测试

- 配置文件：`packages/frontend/vitest.config.ts` 与 `packages/backend/vitest.config.ts`（各自独立，
  后端配置带 `unplugin-swc` 以支持 NestJS 装饰器）
- 默认环境是 `node`；需要 DOM 的组件测试，在文件顶部声明 `// @vitest-environment jsdom`
  （Vitest 4 已移除 `environmentMatchGlobs`，改为按文件声明）
- 测试文件与被测代码同级，命名为 `*.test.ts` / `*.spec.ts`，写法参考 [test-builder.md](./test-builder.md)
- 根命令 `pnpm test` 会依次跑前端与后端的 vitest

## 9. 与 PicGo 方案的差异

| 项目              | PicGo                     | 本项目                          | 原因                                     |
| :---------------- | :------------------------ | :------------------------------ | :--------------------------------------- |
| 仓库结构          | 单包                      | pnpm workspace（3 个子包）      | 前后端与共享类型解耦                     |
| 包管理器          | pnpm                      | pnpm                            | 与上游一致，便于 workspace 链接          |
| 样式方案          | postcss + tailwind        | sass + Element Plus             | 现有样式体系无需 tailwind                |
| 渲染层框架        | React + shadcn            | Vue 3 + Element Plus            | 沿用现有技术栈                           |
| 主进程框架        | 手写 IPC                  | NestJS 微服务 + `ElectronIpcTransport` | 依赖注入、DTO 校验、统一响应信封   |
| 组件测试库        | @testing-library/react    | @vue/test-utils + jsdom         | Vue 对应方案                             |
| 打包体积分析      | 无                        | rollup-plugin-visualizer        | 保留原有的 `report` 体积分析能力           |

## 10. 构建体系迁移的注意点

- 旧的单包布局（`electron/` + `src/`）已拆分为 `packages/frontend`、`packages/backend`、`packages/shared`；
  根 `package.json` 的 `main` 指向 `packages/backend/dist/main/index.js`
- 旧的一体化构建配置已删除，改为每个包各自的 `vite.config.ts`；主进程/预加载用 `vite build --mode main|preload` 分别构建
- 旧的 `electron-builder.json5` + `scripts/electron-builder.mjs` 合并为 `electron-builder.config.ts`
  （镜像设置、`CSC_IDENTITY_AUTO_DISCOVERY`、macOS 图标预检都放在配置里，打包开始时执行一次）
- 后端从「手写 IPC 注册表」改为 NestJS 微服务，频道由 `@Controller` + `@IpcHandle` 声明，
  响应统一由 `ResponseEnvelopeInterceptor` 包装
- 如果再次遇到「同一个文件被打包两份、模块级状态被复制」的现象，优先检查 alias 与相对路径是否被解析成了
  两种不同的模块 id（由 Vite 的解析器统一产出 POSIX 风格的 id，正常情况下不会再出现）

## 11. 迁移后建议的验证顺序

```bash
# 使用 Node 22（.nvmrc）
pnpm install
pnpm lint          # 必须通过：dpdm 循环依赖 + ESLint
pnpm typecheck     # 三个包的类型检查
pnpm dev           # 开发模式：窗口能正常加载，SQLite 初始化正常

# 数据库迁移（新机器或删库后）
python scripts/db-migrate.py        # Windows
python3 scripts/db-migrate.py       # macOS / Linux

pnpm build         # 完整构建并打包当前平台安装包，确认原生模块被解包
```
