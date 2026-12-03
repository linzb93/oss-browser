import { app, BrowserWindow, dialog } from 'electron';
import { join } from 'node:path';
import {debounce} from 'es-toolkit';
import unhandled from 'electron-unhandled';
import { setWindow } from '@/main/modules/window/window.service';
import createMenu from '@/main/modules/menu/menu.service';
import createContextMenu from '@/main/modules/menu/contextMenu.service';
import * as historyService from '../modules/history/history.service';
import * as ossService from '@/main/modules/oss/oss.service';
import AliOSS from '../modules/oss/adapter/Ali/Impl';
import { registerApi } from '../api/index';
import { closeDatabase, initDatabase } from '@/main/infra/db';
import { __dirname, RENDERER_DIST, VITE_DEV_SERVER_URL } from '@/main/shared/constants/path';

let win: BrowserWindow;

const preload = join(__dirname, '../preload/index.mjs');
const indexHtml = join(RENDERER_DIST, 'index.html');
export function createApp() {
    app.whenReady().then(async () => {
        try {
            await initDatabase();
        } catch (error) {
            console.error('[db] 初始化失败', error);
            dialog.showErrorBox('数据库初始化失败', (error as Error).message || String(error));
            app.quit();
            return;
        }

        // 每次启动清理超过保留期（默认 15 天）的历史记录；失败只记日志，不影响启动
        try {
            await historyService.cleanExpired();
        } catch (error) {
            console.error('[history] 清理过期历史记录失败', error);
        }

        historyService.init();
        ossService.add(AliOSS);
        initOssService();
        createWindow();
        setWindow(win);
        createMenu(win);
        createContextMenu(win);
        registerApi();
    });
    setting();
}
/**
 * 初始化当前 OSS 适配器；失败只记录日志，不阻塞窗口创建。
 */
function initOssService() {
    ossService.init().catch(console.error);
}
function setting() {
    unhandled();
    const isMac = process.platform === 'darwin';
    // Set application name for Windows 10+ notifications
    if (!isMac) app.setAppUserModelId(app.getName());

    if (!app.requestSingleInstanceLock()) {
        app.quit();
        process.exit(0);
    }
    app.on('window-all-closed', () => {
        app.quit();
    });
    app.on('before-quit', () => {
        closeDatabase().catch(console.error);
    });
}
async function createWindow() {
    win = new BrowserWindow({
        title: 'OSS Browser',
        webPreferences: {
            spellcheck: false,
            preload,
        },
    });

    if (VITE_DEV_SERVER_URL) {
        // #298
        win.loadURL(VITE_DEV_SERVER_URL);
        // Open devTool if the app is not packaged
        // win.webContents.openDevTools();
    } else {
        win.loadFile(indexHtml);
    }
    win.on('resize', debounce(() => {
        win.webContents.reload();
    }, 500));
}
