/**
 * 构建产物的目录结构（packages/backend/vite.config.ts 决定）
 *
 * ```tree
 * packages/backend/dist
 * ├─┬ main
 * │ └── index.js    > Electron-Main（ESM）
 * └─┬ preload
 *   └── index.mjs   > Preload-Scripts（内容为 CJS，扩展名 .mjs）
 *
 * packages/frontend/dist
 * └── index.html    > Electron-Renderer
 * ```
 */
declare namespace NodeJS {
    interface ProcessEnv {
    /**
     * 渲染进程开发服务器地址，仅在开发模式下由 scripts/dev.mjs 注入；
     * 生产环境为 undefined（见 packages/backend/src/shared/constants/path.ts）。
     */
        VITE_DEV_SERVER_URL?: string
        /** 渲染进程开发服务器地址（开发模式） */
        ELECTRON_RENDERER_URL?: string
    }
}
