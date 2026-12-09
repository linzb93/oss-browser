import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Menu } from 'electron';
import { OssService } from '../oss/oss.service';
import { WindowService } from '../window/window.service';

/**
 * 渲染层右键菜单。
 *
 * 菜单项都只是把动作转发给渲染层，唯一的例外是「粘贴」：
 * 它需要把剪贴板里记下的对象 key 复制到当前目录，涉及 OSS 操作，因此在主进程完成。
 */
@Injectable()
export class ContextMenuService implements OnApplicationBootstrap {
    private readonly logger = new Logger(ContextMenuService.name);

    constructor(
        private readonly windowService: WindowService,
        private readonly ossService: OssService,
    ) {}

    /**
     * 应用启动完成后挂载右键菜单监听。
     * @returns {void}
     */
    onApplicationBootstrap(): void {
        const win = this.windowService.getWindow();
        win.webContents.addListener('context-menu', (_event, params) => {
            Menu.buildFromTemplate([
                {
                    label: '创建目录(Ctrl + D)',
                    click: () => {
                        this.windowService.postRenderer('create-directory');
                    },
                },
                {
                    label: '粘贴',
                    visible: !!this.ossService.getCopiedFile(),
                    click: () => {
                        void this.paste();
                    },
                },
                {
                    label: '刷新页面',
                    click: () => {
                        this.windowService.postRenderer('reload');
                    },
                },
                {
                    label: '收藏目录',
                    click: () => {
                        this.windowService.postRenderer('collect');
                    },
                },
                {
                    label: '设为首页',
                    click: () => {
                        this.windowService.postRenderer('set-index');
                    },
                },
            ]).popup({
                x: params.x + 5,
                y: params.y + 15,
            });
        });
        this.logger.log('右键菜单已就绪');
    }

    /**
     * 执行粘贴：把剪贴板里的文件复制到当前目录。
     * @returns {Promise<void>}
     */
    private async paste(): Promise<void> {
        const source = this.ossService.getCopiedFile();
        if (!source) {
            return;
        }
        const targetDir = this.ossService.getCurrentPath();
        try {
            // 确认是否改名
            const newName = await this.windowService.requestRenderer<string | null>('paste-rename', {
                name: source.name,
            });
            if (!newName) {
                return;
            }
            // 检查当前目录是否存在同名文件/目录
            const exists =
                (await this.ossService.objectExists(`${targetDir}${newName}`)) ||
                (await this.ossService.objectExists(`${targetDir}${newName}/`));
            if (exists) {
                const overwrite = await this.windowService.requestRenderer<boolean>('paste-confirm', {
                    name: newName,
                });
                if (!overwrite) {
                    return;
                }
            }
            await this.ossService.copyFile(source.path, `${targetDir}${newName}`);
            // 粘贴成功后清空剪贴板，右键菜单的「粘贴」项随之隐藏
            this.ossService.setCopiedFile(null);
            this.windowService.postRenderer('reload');
        } catch (error) {
            console.error(error);
        }
    }
}
