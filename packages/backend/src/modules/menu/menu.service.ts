import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { app, dialog, Menu, shell, type BrowserWindow } from 'electron';
import { root } from '@/shared/constants/path';
import { WindowService } from '../window/window.service';

/**
 * 应用菜单。
 *
 * 菜单里的大部分快捷键项都是隐藏的（visible: false），只借用 accelerator 把按键
 * 转发给渲染层处理（返回上一级、打开文件、复制地址等）。
 */
@Injectable()
export class MenuService implements OnApplicationBootstrap {
    private readonly logger = new Logger(MenuService.name);

    constructor(private readonly windowService: WindowService) {}

    /**
     * 应用启动完成后安装菜单。
     * @returns {void}
     */
    onApplicationBootstrap(): void {
        const win = this.windowService.getWindow();
        Menu.setApplicationMenu(this.buildMenu(win));
        this.logger.log('应用菜单已就绪');
    }

    /**
     * 构建菜单模板。
     * @param {BrowserWindow} win - 主窗口
     * @returns {Menu} 菜单实例
     */
    private buildMenu(win: BrowserWindow): Menu {
        return Menu.buildFromTemplate([
            {
                label: '应用',
                submenu: [
                    { role: 'reload' },
                    {
                        label: 'about',
                        click: () => {
                            dialog.showMessageBox({
                                title: '关于我们',
                                message: `${app.getVersion()}\n @copyright ${new Date().getFullYear()} linzb93`,
                            });
                        },
                    },
                    {
                        label: '返回上一级',
                        accelerator: 'Backspace',
                        visible: false,
                        click: () => {
                            this.windowService.postRenderer('back');
                        },
                    },
                    {
                        label: '切换上一个',
                        accelerator: 'Up',
                        visible: false,
                        click: () => {
                            this.windowService.postRenderer('location', {
                                isDown: false,
                            });
                        },
                    },
                    {
                        label: '切换下一个',
                        accelerator: 'Down',
                        visible: false,
                        click: () => {
                            this.windowService.postRenderer('location', {
                                isDown: true,
                            });
                        },
                    },
                    {
                        label: '打开文件',
                        accelerator: 'Enter',
                        visible: false,
                        click: () => {
                            this.windowService.postRenderer('enter', {});
                        },
                    },
                    {
                        label: '创建目录',
                        accelerator: 'Ctrl + D',
                        visible: false,
                        click: () => {
                            this.windowService.postRenderer('create-directory');
                        },
                    },
                    {
                        label: '复制地址',
                        accelerator: 'Ctrl + Shift + U',
                        visible: false,
                        click: () => {
                            this.windowService.postRenderer('copy-url');
                        },
                    },
                    {
                        label: '复制样式',
                        accelerator: 'Ctrl + Shift + C',
                        visible: false,
                        click: () => {
                            this.windowService.postRenderer('copy-style');
                        },
                    },
                    {
                        label: '刷新应用',
                        click: () => {
                            win.webContents.reload();
                        },
                    },
                    { type: 'separator' },
                    { role: 'quit' },
                ],
            },
            {
                label: '调试',
                submenu: [
                    {
                        label: '打开缓存页面',
                        click: () => {
                            shell.openPath(root);
                        },
                    },
                    {
                        label: '开发者工具',
                        click: () => {
                            win.webContents.openDevTools();
                        },
                    },
                    { role: 'copy', visible: false },
                    { role: 'paste', visible: false },
                ],
            },
        ]);
    }
}
