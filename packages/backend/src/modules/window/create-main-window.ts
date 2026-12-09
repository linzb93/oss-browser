import { join } from 'node:path';
import { BrowserWindow } from 'electron';
import { RENDERER_DIST, VITE_DEV_SERVER_URL, __dirname } from '@/shared/constants/path';

/**
 * 创建主窗口。
 *
 * 产物布局见 `packages/backend/vite.config.ts`：
 * 主进程在 `dist/main/index.js`，预加载在 `dist/preload/index.mjs`，
 * 因此这里用 `__dirname`（dist/main）相对定位预加载脚本。
 * @returns {BrowserWindow} 主窗口实例
 */
export function createMainWindow(): BrowserWindow {
    const preload = join(__dirname, '../preload/index.mjs');
    const win = new BrowserWindow({
        title: 'OSS Browser',
        width: 1000,
        height: 800,
        webPreferences: {
            spellcheck: false,
            preload,
        },
    });

    if (VITE_DEV_SERVER_URL) {
        win.loadURL(VITE_DEV_SERVER_URL);
    } else {
        win.loadFile(join(RENDERER_DIST, 'index.html'));
    }

    return win;
}
