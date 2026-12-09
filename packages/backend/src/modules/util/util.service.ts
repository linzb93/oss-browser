import { createWriteStream } from 'node:fs';
import { dirname, isAbsolute, join, parse, resolve as resolvePath, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import fsp from 'fs-extra';
import { clipboard, dialog, shell } from 'electron';
import pMap from 'p-map';
import { castArray } from 'es-toolkit/compat';
import { interval, Subject, takeUntil } from 'rxjs';
import { WindowService } from '@/modules/window/window.service';
import { summarizeDownload, type DownloadTarget } from './download';
import type { DownloadProgressItem, DownloadProgressPayload } from '@oss-browser/shared';

/** 同时下载的文件数 */
const DOWNLOAD_CONCURRENCY = 4;
/** 下载进度推送间隔（毫秒） */
const DOWNLOAD_TICK = 1000;
/** socket 空闲超时（毫秒）：超过该时间没有任何数据即判定失败 */
const SOCKET_IDLE_TIMEOUT = 30_000;

/**
 * 从在线地址里取文件名，地址无法解析时返回原始字符串
 * @param url 在线地址
 */
const toFileName = (url: string) => {
    try {
        return decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || url);
    } catch {
        return url;
    }
};

/**
 * 把下载异常转成简短、可读的错误信息
 * @param error 捕获到的异常
 */
const getDownloadErrorMessage = (error: unknown) => {
    if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
            return '下载超时';
        }
        return error.message;
    }
    return error instanceof Error ? error.message : String(error);
};

/**
 * 下载单个文件
 * 不使用`win.webContents.downloadURL 方法是因为存在批量下载，不可能每个文件都选择一次下载目录。
 * 无论成功还是失败都会 resolve，避免单个文件失败导致整批下载一直挂起。
 * @param target 下载目标
 * @param item 该文件的进度对象，直接原地更新
 * @param savedPath 本地保存目录
 */
function downloadOne(target: DownloadTarget, item: DownloadProgressItem, savedPath: string): Promise<void> {
    return new Promise<void>((resolve) => {
        const localPath = join(savedPath, target.path);
        // 防止对象 key 里的相对路径跳出用户选择的目录
        const root = resolvePath(savedPath);
        const resolved = resolvePath(localPath);
        const safe = resolved === root || resolved.startsWith(root.endsWith(sep) ? root : root + sep);

        let settled = false;
        // 是否已经开始写入磁盘（失败时用于清理半截文件）
        let writing = false;
        const settle = (failed: boolean, message?: string) => {
            if (settled) {
                return;
            }
            settled = true;
            item.finished = true;
            if (failed) {
                item.failed = true;
                // 打印完整在线地址，便于区分是地址拼错还是对象本身不存在
                console.log(`下载失败：${target.url}`, message);
                if (writing) {
                    fsp.remove(localPath).catch(() => {});
                }
            } else {
                item.progress = 100;
            }
            resolve();
        };

        if (!safe) {
            settle(true, '本地路径越界');
            return;
        }

        if (!URL.canParse(target.url)) {
            settle(true, '在线地址不合法');
            return;
        }

        (async () => {
            try {
                await fsp.mkdir(dirname(localPath), { recursive: true });

                const response = await axios.get<Readable>(target.url, {
                    responseType: 'stream',
                    // 与原来的 socket 空闲超时保持一致：超过该时间没有数据就中止
                    timeout: SOCKET_IDLE_TIMEOUT,
                    // 下载的是原始文件，不能让 axios 自动解压，否则文件内容/进度都会失真
                    decompress: false,
                    headers: { 'Accept-Encoding': 'identity' },
                    // 状态码自行判断，便于及时销毁非 200 响应的连接
                    validateStatus: () => true,
                });
                const stream = response.data;
                if (response.status !== 200) {
                    stream.destroy();
                    settle(true, `HTTP ${response.status}`);
                    return;
                }

                item.size = Number(response.headers['content-length']) || 0;
                stream.on('data', (chunk: Buffer) => {
                    item.loaded += chunk.length;
                    if (item.size) {
                        // 留 1% 给写入完成
                        item.progress = Math.min(Math.round((item.loaded / item.size) * 100), 99);
                    }
                });

                writing = true;
                await pipeline(stream, createWriteStream(localPath));
                settle(false);
            } catch (error) {
                settle(true, getDownloadErrorMessage(error));
            }
        })().catch((error: Error) => {
            settle(true, error.message);
        });
    });
}

/**
 * 工具函数管理（剪贴板、下载、打开文件、删除本地文件）。
 */
@Injectable()
export class UtilService {
    private readonly logger = new Logger(UtilService.name);

    constructor(private readonly windowService: WindowService) {}

    /**
     * 复制文本到剪贴板
     * @param content 复制的内容
     */
    copy(content: string): void {
        clipboard.writeText(content);
    }

    /**
     * 批量下载文件（单文件、目录、批量下载共用）
     * @param targets 下载目标，`path` 为保留目录结构的本地相对路径
     * @returns {Promise<void>}
     */
    async download(targets: DownloadTarget[]): Promise<void> {
        // 空目录：不弹出保存目录选择框，直接通知渲染层结束
        if (!targets.length) {
            this.emitDownload('download-finished', [], '');
            return;
        }
        const items: DownloadProgressItem[] = targets.map((target) => ({
            key: target.key,
            path: target.path,
            size: 0,
            loaded: 0,
            progress: 0,
            finished: false,
        }));
        this.emitDownload('downloading', items, '');

        const result = await dialog.showOpenDialog({
            properties: ['openDirectory'],
        });
        if (result.canceled || !result.filePaths.length) {
            this.emitDownload('download-canceled', items, '');
            return;
        }
        const savedPath = result.filePaths[0];
        this.emitDownload('downloading', items, savedPath);

        // 周期性推送进度，避免每个文件都往渲染层发消息
        const task$ = new Subject<void>();
        interval(DOWNLOAD_TICK)
            .pipe(takeUntil(task$))
            .subscribe(() => {
                this.emitDownload('downloading', items, savedPath);
            });

        try {
            await pMap(
                targets,
                (target, index) => downloadOne(target, items[index], savedPath),
                { concurrency: DOWNLOAD_CONCURRENCY },
            );
        } finally {
            // 无论成功失败都要停掉定时器，避免进度推送泄漏
            task$.next();
            task$.complete();
        }
        this.emitDownload('download-finished', items, savedPath);
    }

    /**
     * 兼容以在线地址（逗号分隔）触发下载的场景。
     * 本地相对路径退化为文件名，不再依赖 domain 字符串替换。
     * @param paths 在线地址，多个用逗号分隔
     * @returns {Promise<void>}
     */
    async downloadUrls(paths: string): Promise<void> {
        const list = castArray(paths.split(','))
            .map((item) => item.trim())
            .filter(Boolean);
        await this.download(
            list.map((url) => {
                const name = toFileName(url);
                return {
                    url,
                    key: name,
                    path: name,
                };
            }),
        );
    }

    /**
     * 删除本地文件或目录，用于「上传完成后删除源文件」。
     * 目录会连同其中的文件一起被删除，调用方需保证传入的是用户确实上传过的源路径。
     * @param paths 本地绝对路径列表
     * @returns {Promise<void>}
     */
    async removeLocalFiles(paths: string[]): Promise<void> {
        // 只处理绝对路径，并排除磁盘根目录，避免误删
        const list = [...new Set((paths || []).filter((path) => isAbsolute(path) && parse(path).root !== path))];
        const failed: string[] = [];
        await pMap(
            list,
            async (path) => {
                try {
                    await fsp.remove(path);
                } catch {
                    failed.push(path);
                }
            },
            { concurrency: 4 },
        );
        if (failed.length) {
            throw new Error(`源文件删除失败：${failed.join('、')}`);
        }
    }

    /**
     * 打开网页或本地目录
     * @param type 打开方式：`path` 本地路径，`web` 网页
     * @param url 目标地址，多个用逗号分隔
     * @returns {Promise<void>}
     */
    async open(type: 'path' | 'web' | 'vscode', url: string): Promise<void> {
        const pathList = castArray(url.split(','));
        await pMap(
            pathList,
            (path) => {
                if (type === 'path') {
                    shell.openPath(path);
                    return;
                }
                if (type === 'web') {
                    shell.openExternal(path);
                }
            },
            { concurrency: 4 },
        );
    }

    /**
     * 把下载进度推送给渲染层
     * @param type 消息类型
     * @param items 全量进度明细
     * @param savedPath 本地保存目录
     */
    private emitDownload(
        type: DownloadProgressPayload['type'],
        items: DownloadProgressItem[],
        savedPath: string,
    ): void {
        const win = this.windowService.getWindow();
        if (!win || win.isDestroyed()) {
            return;
        }
        this.windowService.postRenderer('download-progress', {
            type,
            savedPath,
            ...summarizeDownload(items),
        });
    }
}
