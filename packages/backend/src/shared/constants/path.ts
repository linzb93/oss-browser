import { join, dirname } from 'node:path';
import { app } from 'electron';
import { fileURLToPath } from 'node:url';

// 产物布局（见 packages/backend/vite.config.ts）：
//   packages/backend/dist/main/index.js      主进程
//   packages/backend/dist/preload/index.mjs  预加载
//   packages/frontend/dist/index.html        渲染进程
export const __dirname = dirname(fileURLToPath(import.meta.url)); // .../packages/backend/dist/main
const BACKEND_ROOT = join(__dirname, '../..');                    // .../packages/backend
const PACKAGES_ROOT = join(BACKEND_ROOT, '..');                   // .../packages
export const RENDERER_DIST = join(PACKAGES_ROOT, 'frontend', 'dist');
export const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;
export const MAIN_DIST = join(BACKEND_ROOT, 'dist');
export const root = join(app.getPath('userData'), 'UserData');
export const dbPath = join(root, 'data.sqlite');
export const tempPath = join(root, '.temp');
export const serverStaticPath = join(root, 'pages');
export const publicPath = join(app.getAppPath(), './public');
