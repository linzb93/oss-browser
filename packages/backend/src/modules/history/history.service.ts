import { join, basename } from 'node:path';
import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import dayjs from 'dayjs';
import slash from 'slash';
import { Subject, takeUntil } from 'rxjs';
import { type Database } from '@/types/api';
import { type IPage } from '@/types/vo';
import { AppMetaRepository } from '../app-meta/app-meta.repository';
import { OssEventsService } from '../oss/modules/events/oss.events';
import { HistoryRepository } from './history.repository';

/**
 * 历史记录项结构
 */
type HistoryItem = Database['history'][number];

/**
 * 历史记录的保留天数，启动时清理更早的记录
 */
export const RETENTION_DAYS = 15;

/**
 * 上传历史管理。
 *
 * 上传成功后由 `OssEventsService` 触发写入，删除对象后同步清理对应记录；
 * 启动时顺带清理超过保留期的数据。
 */
@Injectable()
export class HistoryService implements OnApplicationBootstrap, OnModuleDestroy {
    private readonly logger = new Logger(HistoryService.name);

    /**
     * 用于在模块销毁时解除事件订阅
     */
    private readonly destroy$ = new Subject<void>();

    constructor(
        private readonly historyRepository: HistoryRepository,
        private readonly appMetaRepository: AppMetaRepository,
        private readonly ossEvents: OssEventsService,
    ) {}

    /**
     * 启动时清理过期记录，并开始监听上传 / 删除事件。
     * @returns {Promise<void>}
     */
    async onApplicationBootstrap(): Promise<void> {
        this.init();
        try {
            const removed = await this.cleanExpired();
            if (removed > 0) {
                this.logger.log(`已清理 ${removed} 条超过 ${RETENTION_DAYS} 天的上传历史`);
            }
        } catch (error) {
            this.logger.error(`清理过期历史记录失败：${(error as Error).message}`);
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
     * 从数据库获取分页的历史记录列表（按写入顺序倒序）。
     * @param {IPage} param - 分页参数
     * @returns {Promise<{ list: HistoryItem[]; totalCount: number }>} 当前页数据与总数
     */
    async get(param: IPage): Promise<{ list: HistoryItem[]; totalCount: number }> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        const { pageIndex, pageSize } = param;

        if (!accountId || pageSize <= 0 || pageIndex <= 0) {
            return {
                list: [],
                totalCount: 0,
            };
        }

        const [rows, totalCount] = await this.historyRepository.findAndCount(accountId, pageIndex, pageSize);

        return {
            list: rows.map((row) => ({
                id: row.id,
                path: row.path,
                createTime: row.createTime,
            })),
            totalCount,
        };
    }

    /**
     * 添加项目到历史记录。
     * @param {{ prefix: string; names: string }} data - 包含前缀和逗号分隔名称的数据
     * @returns {Promise<void>} 完成后不返回值
     */
    async add(data: { prefix: string; names: string }): Promise<void> {
        const list = data.names
            .split(',')
            .filter((item) => !!item && !item.endsWith('/'))
            .map((item) => slash(join(data.prefix, basename(item))));

        if (!list.length) {
            return;
        }

        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            throw new Error('当前没有选中的账号');
        }

        const now = dayjs().format('YYYY-MM-DD HH:mm:ss');
        await this.historyRepository.insertMany(
            list.map((path) => ({
                accountId,
                path,
                createTime: now,
            })),
        );
    }

    /**
     * 按 id 从历史记录中移除项目。
     * @param {number[]} ids - 要移除的历史记录 id 列表
     * @returns {Promise<void>} 完成后不返回值
     */
    async remove(ids: number[]): Promise<void> {
        const idList = (ids ?? []).filter((id) => Number.isFinite(id));
        if (!idList.length) {
            return;
        }

        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            return;
        }

        await this.historyRepository.deleteByIds(accountId, idList);
    }

    /**
     * 按 OSS 路径从历史记录中移除项目（删除 OSS 文件后同步清理）。
     * @param {string[]} paths - 要移除的对象 key 列表
     * @returns {Promise<void>} 完成后不返回值
     */
    async removeByPaths(paths: string[]): Promise<void> {
        const pathList = paths.filter((item) => !!item);
        if (!pathList.length) {
            return;
        }

        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            return;
        }

        await this.historyRepository.deleteByPaths(accountId, pathList);
    }

    /**
     * 清理超过保留期的历史记录。
     *
     * `create_time` 统一按 `YYYY-MM-DD HH:mm:ss` 写入，因此可以直接做字符串比较；
     * `create_time` 为空的历史数据（历史遗留）不参与清理。
     * @param {number} [days] - 保留天数，默认 {@link RETENTION_DAYS}
     * @returns {Promise<number>} 删除的行数
     */
    async cleanExpired(days: number = RETENTION_DAYS): Promise<number> {
        const cutoff = dayjs().subtract(days, 'day').format('YYYY-MM-DD HH:mm:ss');
        return await this.historyRepository.cleanExpired(cutoff);
    }

    /**
     * 订阅 OSS 的上传 / 删除事件。
     * @returns {void}
     */
    private init(): void {
        this.ossEvents.added$.pipe(takeUntil(this.destroy$)).subscribe((params) => {
            this.add(params).catch((error: Error) => this.logger.error(`写入上传历史失败：${error.message}`));
        });
        this.ossEvents.removed$.pipe(takeUntil(this.destroy$)).subscribe((paths) => {
            this.removeByPaths(paths.split(',')).catch((error: Error) =>
                this.logger.error(`清理上传历史失败：${error.message}`),
            );
        });
    }
}
