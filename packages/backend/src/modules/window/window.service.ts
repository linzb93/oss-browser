import { Injectable } from '@nestjs/common';
import { Window } from '@doubleshot/nest-electron';
import { ipcMain, type BrowserWindow } from 'electron';

/**
 * 主窗口访问服务。
 *
 * 窗口实例由 `ElectronModule.registerAsync` 创建并以 `@Window()` 注入，
 * 这里统一封装「主进程 → 渲染层」的两种通信方式：
 *
 * - `postRenderer`：单向推送（`main-post` 频道 + method 分发）；
 * - `requestRenderer`：主进程发起、等待渲染层回传结果（`main-post-receive`）。
 */
@Injectable()
export class WindowService {
    /**
     * 渲染层回传结果时用于匹配请求的自增 ID
     */
    private requestId = 0;

    /**
     * 待回传的请求：requestId -> resolve
     */
    private readonly pendingRequests = new Map<number, (data: any) => void>();

    /**
     * `main-post-receive` 只需要注册一次
     */
    private receiverRegistered = false;

    constructor(@Window() private readonly win: BrowserWindow) {}

    /**
     * 获取主窗口实例。
     * @returns {BrowserWindow} 主窗口
     */
    getWindow(): BrowserWindow {
        return this.win;
    }

    /**
     * 向渲染层推送消息。
     * @param {string} eventName - 消息名称，渲染层按它分发到对应的处理器
     * @param {any} [params] - 消息数据
     * @returns {void}
     */
    postRenderer(eventName: string, params?: any): void {
        this.win.webContents.send('main-post', {
            method: eventName,
            data: params,
        });
    }

    /**
     * 向渲染层发起一次请求，并等待渲染层回传结果。
     * @param {string} method - 请求名称
     * @param {any} [data] - 请求参数
     * @returns {Promise<T | undefined>} 渲染层回传的数据
     */
    requestRenderer<T = any>(method: string, data?: any): Promise<T | undefined> {
        return new Promise((resolve) => {
            this.ensureReceiver();
            const id = ++this.requestId;
            this.pendingRequests.set(id, resolve);
            this.win.webContents.send('main-post', {
                requestId: id,
                method,
                data,
                listener: true,
            });
        });
    }

    /**
     * 注册渲染层回传结果的监听（只注册一次）。
     * @returns {void}
     */
    private ensureReceiver(): void {
        if (this.receiverRegistered) {
            return;
        }
        this.receiverRegistered = true;
        ipcMain.on('main-post-receive', (_event, raw: string) => {
            const { requestId, data } = JSON.parse(raw);
            const resolve = this.pendingRequests.get(requestId);
            if (resolve) {
                this.pendingRequests.delete(requestId);
                resolve(data);
            }
        });
    }
}
