import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

/**
 * 上传 / 删除事件。
 *
 * 上传历史模块订阅这两个事件，实现「上传成功后记录、删除对象后清理历史」，
 * 这样 OSS 模块不需要反向依赖历史模块。
 */
@Injectable()
export class OssEventsService {
    /**
     * 有新对象上传成功（含复制在线文件）。
     */
    readonly added$ = new Subject<{ prefix: string; names: string }>();

    /**
     * 有对象被删除，携带逗号分隔的对象 key。
     */
    readonly removed$ = new Subject<string>();

    /**
     * 通知订阅方：有对象上传成功。
     * @param {{ prefix: string; names: string }} payload - 上传目录与文件名（多个用逗号分隔）
     */
    emitAdded(payload: { prefix: string; names: string }): void {
        this.added$.next(payload);
    }

    /**
     * 通知订阅方：有对象被删除。
     * @param {string} paths - 逗号分隔的对象 key
     */
    emitRemoved(paths: string): void {
        this.removed$.next(paths);
    }
}
