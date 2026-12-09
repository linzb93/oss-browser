import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

/**
 * 账号变更事件。
 *
 * 用 RxJS Subject 代替原来的 `node:events` EventEmitter：
 * 事件类型在编译期就能校验，订阅方也能用 `takeUntil` 等操作符统一释放。
 *
 * 目前只有一个订阅方（OSS 适配器需要在切换账号后重新初始化），
 * 所以放在账号模块里导出，由 `OssModule` 订阅。
 */
@Injectable()
export class AccountEventsService {
    /**
     * 当前账号被切换（渲染层选择另一个账号）。
     */
    readonly currentChanged$ = new Subject<number>();

    /**
     * 默认账号 ID 被改写（保存账号、切换默认账号）。
     */
    readonly defaultChanged$ = new Subject<number>();

    /**
     * 通知订阅方：当前账号已切换。
     * @param {number} id - 新的账号 ID
     */
    emitCurrentChanged(id: number): void {
        this.currentChanged$.next(id);
    }

    /**
     * 通知订阅方：默认账号 ID 已变更。
     * @param {number} id - 新的默认账号 ID
     */
    emitDefaultChanged(id: number): void {
        this.defaultChanged$.next(id);
    }
}
