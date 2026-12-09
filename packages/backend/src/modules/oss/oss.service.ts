import { join, dirname, basename, extname } from 'node:path';
import { Readable } from 'node:stream';
import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import fs from 'fs-extra';
import { interval, Subject, takeUntil, map } from 'rxjs';
import { cloneDeep } from 'es-toolkit';
import slash from 'slash';
import { type FileItem } from '@/types/vo';
import { AccountEventsService } from '../account/account.events';
import { WindowService } from '../window/window.service';
import BaseOss from './adapter/Base';
import { type OssConfig } from './clients/ali-oss';
import { AliOssService } from './clients/ali-oss/ali-oss.service';
import { OssEventsService } from './modules/events/oss.events';
import { type AddOptions } from './oss.dto';
import { OSS_ADAPTER } from './oss.constants';

/**
 * fetch 响应体的类型（跟随当前运行环境里的 fetch 实现）
 */
type FetchBody = NonNullable<Awaited<ReturnType<typeof fetch>>['body']>;

/**
 * OSS 业务服务。
 *
 * 持有当前适配器实例（阿里云 OSS），并维护两块跨调用状态：
 * - `copiedFile`：右键菜单「复制」记下的对象，供「粘贴」使用；
 * - `currentPath`：渲染层当前所在目录，粘贴时作为目标目录。
 *
 * 切换 / 保存账号后由 `AccountEventsService` 触发适配器重新初始化。
 */
@Injectable()
export class OssService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
    private readonly logger = new Logger(OssService.name);

    /**
     * 复制的文件信息（剪贴板）
     */
    private copiedFile: { name: string; path: string } | null = null;

    /**
     * 当前目录（渲染层导航时上报）
     */
    private currentPath = '';

    /**
     * 用于在模块销毁时解除事件订阅
     */
    private readonly destroy$ = new Subject<void>();

    constructor(
        @Inject(OSS_ADAPTER) private readonly app: BaseOss,
        private readonly windowService: WindowService,
        private readonly accountEvents: AccountEventsService,
        private readonly ossEvents: OssEventsService,
        private readonly aliOssService: AliOssService,
    ) {}

    /**
     * 订阅账号变更：默认账号变化或切换账号后重新初始化适配器。
     * @returns {void}
     */
    onModuleInit(): void {
        this.accountEvents.currentChanged$.pipe(takeUntil(this.destroy$)).subscribe(() => {
            void this.init();
        });
        this.accountEvents.defaultChanged$.pipe(takeUntil(this.destroy$)).subscribe(() => {
            void this.init();
        });
    }

    /**
     * 应用启动后按当前账号初始化一次适配器。
     *
     * 初始化失败（例如还没选账号）只记日志，不阻塞启动。
     * @returns {Promise<void>}
     */
    async onApplicationBootstrap(): Promise<void> {
        try {
            await this.init();
        } catch (error) {
            this.logger.warn(`OSS 适配器初始化失败：${(error as Error).message}`);
        }
    }

    /**
     * 模块销毁时释放订阅。
     * @returns {void}
     */
    onModuleDestroy(): void {
        this.destroy$.next();
        this.destroy$.complete();
    }

    /**
     * 设置复制的文件。
     * @param {{ name: string; path: string } | null} file - 文件信息，含文件名与对象 key
     * @returns {void}
     */
    setCopiedFile(file: { name: string; path: string } | null): void {
        this.copiedFile = file;
    }

    /**
     * 获取复制的文件。
     * @returns {{ name: string; path: string } | null} 复制的文件信息
     */
    getCopiedFile(): { name: string; path: string } | null {
        return this.copiedFile;
    }

    /**
     * 设置当前目录。
     * @param {string} path - 目录路径，以 `/` 收尾
     * @returns {void}
     */
    setCurrentPath(path: string): void {
        this.currentPath = path;
    }

    /**
     * 获取当前目录。
     * @returns {string} 当前目录
     */
    getCurrentPath(): string {
        return this.currentPath;
    }

    /**
     * 获取文件列表。
     * @param {{ prefix: string; pageSize: number; direction: 'reset' | 'next' | 'prev' }} data - 分页参数
     * @returns {Promise<{ list: FileItem[]; hasNext: boolean; hasPrev: boolean; page: number }>} 文件列表分页结果
     */
    async getFileList(data: {
        prefix: string;
        pageSize: number;
        direction: 'reset' | 'next' | 'prev';
    }): Promise<{
        list: FileItem[];
        hasNext: boolean;
        hasPrev: boolean;
        page: number;
    }> {
        return await this.app.getFileList(data);
    }

    /**
     * 创建目录。
     * @param {AddOptions} params - 目录前缀与名称
     * @returns {Promise<void>}
     */
    async addDirectory(params: AddOptions): Promise<void> {
        await this.app.addDirectory(params);
    }

    /**
     * 复制文件到目标路径。
     * @param {string} sourcePath - 源对象 key
     * @param {string} targetPath - 目标对象 key
     * @returns {Promise<void>}
     */
    async copyFile(sourcePath: string, targetPath: string): Promise<void> {
        await this.app.copyFile(sourcePath, targetPath);
    }

    /**
     * 重命名文件：OSS 没有原生的重命名接口，由适配器用复制 + 删除实现。
     * @param {string} sourcePath - 源对象 key
     * @param {string} targetPath - 目标对象 key
     * @returns {Promise<void>}
     */
    async renameFile(sourcePath: string, targetPath: string): Promise<void> {
        await this.app.renameFile(sourcePath, targetPath);
    }

    /**
     * 判断对象是否存在。
     * @param {string} name - 对象 key
     * @returns {Promise<boolean>} 是否存在
     */
    async objectExists(name: string): Promise<boolean> {
        return await this.app.head(name);
    }

    /**
     * 删除对象（目录会展开成目录下的所有文件）。
     * @param {string} paths - 逗号分隔的对象 key
     * @returns {Promise<any>} 适配器的删除结果
     */
    async deleteFile(paths: string): Promise<any> {
        const unsuccessfulList = await this.app.deleteFile(paths);
        this.ossEvents.emitRemoved(paths);
        return unsuccessfulList;
    }

    /**
     * 上传文件，支持批量目录上传。
     * @param {AddOptions} data - 上传目录与本地文件路径（多个用逗号分隔）
     * @returns {Promise<void>}
     */
    async upload(data: AddOptions): Promise<void> {
        const { names, prefix } = data;
        const list = names
            .split(',')
            .map((name) => {
                if (!extname(name)) {
                    // 上传的是目录
                    const fileDirname = slash(dirname(name));
                    return readDirectoryRecursively(name).map((originLocalPath) => {
                        const localPath = slash(originLocalPath);
                        return {
                            localPath,
                            ossPath: localPath.replace(`${fileDirname}/`, ''),
                        };
                    });
                }
                return {
                    localPath: slash(name),
                    ossPath: basename(name),
                };
            })
            .flat();
        const task$ = new Subject<void>();
        let statusList = list.map((item) => {
            return {
                path: slash(join(prefix, item.ossPath)),
                size: 0,
                finished: false,
            };
        });
        this.app.addUploadListener((progressData) => {
            const { path, progress, size } = progressData;
            statusList = statusList.map((item) => {
                // 用完整的 oss path 进行对比
                if (item.path === path) {
                    return {
                        ...item,
                        path: item.path,
                        progress,
                        size,
                        finished: progress === 100,
                    };
                }
                return {
                    ...item,
                    size: item.size,
                    path: item.path,
                };
            });
            if (statusList.every((item) => item.finished)) {
                task$.next();
                task$.complete();
            }
        });
        list.forEach((item) => {
            void this.app.upload(prefix, item);
        });

        const timer$ = interval(2000).pipe(
            map((data) => `已经经过了${data}秒`),
            takeUntil(task$),
            takeUntil(this.destroy$),
        );
        timer$.subscribe({
            next: () => {
                this.windowService.postRenderer('upload-progress', {
                    type: 'uploading',
                    data: cloneDeep(statusList),
                });
            },
            complete: () => {
                this.ossEvents.emitAdded({
                    prefix,
                    names,
                });
                this.windowService.postRenderer('upload-progress', {
                    type: 'upload-finished',
                    data: cloneDeep(statusList),
                });
            },
        });
    }

    /**
     * 复制在线文件：把在线地址的文件以流的方式上传到指定目录。
     * @param {{ prefix: string; url: string; name?: string }} data - 目标目录、在线地址，以及重命名后的文件名
     * @returns {Promise<void>}
     */
    async copyOnlineFile(data: { prefix: string; url: string; name?: string }): Promise<void> {
        const { prefix } = data;
        const { url, name: originName } = parseOnlineUrl(data.url);
        const fileName = data.name?.trim() || originName;
        if (!fileName) {
            throw new Error('无法从在线地址中解析出文件名，请重命名后再上传');
        }
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`获取在线文件失败（HTTP ${response.status}）`);
        }
        if (!response.body) {
            throw new Error('在线文件内容为空');
        }
        // 长度未知时交给 ali-oss 用 chunked 编码
        const size = Number(response.headers.get('content-length')) || 0;
        // 边下载边上传，避免把整个文件读进内存
        const stream = bodyToStream(response.body);
        await this.app.putStream(prefix, {
            ossPath: fileName,
            stream,
            size,
        });
        this.ossEvents.emitAdded({
            prefix,
            names: fileName,
        });
    }

    /**
     * 下载文件：支持单文件、目录与批量下载。
     * @param {string} paths - oss 对象 key，多个用逗号分隔；目录以 `/` 结尾
     * @returns {Promise<void>}
     */
    async download(paths: string): Promise<void> {
        await this.app.download(paths);
    }

    /**
     * 用给定的凭据拉取 bucket 列表。
     * @param {OssConfig} options - OSS 客户端配置
     * @returns {Promise<{ name: string }[]>} bucket 列表
     */
    async getBuckets(options: OssConfig): Promise<{ name: string }[]> {
        return await this.aliOssService.getBuckets(options);
    }

    /**
     * 按当前账号初始化适配器。
     * @returns {Promise<void>}
     */
    async init(): Promise<void> {
        await this.app.init();
    }
}

/**
 * 把在线响应的 body 转成 Node 可读流。
 * 这里通过读取器手动迭代，而不是直接用 Readable.fromWeb，以免不同 web 流实现之间的品牌校验问题。
 * @param body 在线响应的 body
 * @returns Node 可读流
 */
function bodyToStream(body: FetchBody) {
    const reader = body.getReader();
    return Readable.from(
        (async function* () {
            try {
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) {
                        return;
                    }
                    yield value;
                }
            } finally {
                reader.releaseLock();
            }
        })(),
    );
}

/**
 * 解析在线文件地址：补全协议头并提取原文件名
 * @param url 用户输入的在线地址
 * @returns 规范化后的地址与文件名（地址末尾没有文件名时为空字符串）
 */
function parseOnlineUrl(url: string) {
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    let pathname = '';
    try {
        pathname = new URL(normalized).pathname;
    } catch {
        throw new Error('在线文件地址不合法');
    }
    const segment = pathname.split('/').filter(Boolean).pop() || '';
    try {
        return {
            url: normalized,
            name: decodeURIComponent(segment),
        };
    } catch {
        // 地址里有非法的转义字符时，直接使用原始片段
        return {
            url: normalized,
            name: segment,
        };
    }
}

/**
 * 读取一个文件夹里的所有文件（递归）。
 * @param directory 目录绝对路径
 * @returns 文件绝对路径列表
 */
function readDirectoryRecursively(directory: string): string[] {
    let fileList: string[] = [];
    const files = fs.readdirSync(directory);

    files.forEach((file: any) => {
        const filePath = join(directory, file);
        const stats = fs.statSync(filePath);

        if (stats.isDirectory()) {
            // 如果是目录，递归调用该函数
            fileList = fileList.concat(readDirectoryRecursively(filePath));
        } else {
            // 如果是文件，将文件名添加到列表中
            fileList.push(filePath);
        }
    });

    return fileList;
}
