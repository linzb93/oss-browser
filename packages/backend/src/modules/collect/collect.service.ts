import { Injectable } from '@nestjs/common';
import { AppMetaRepository } from '@/infra/database/app-meta.repository';
import { type Database } from '@/types/api';
import { CollectRepository } from './collect.repository';

/**
 * 收藏目录管理。
 *
 * 收藏项按账号隔离，账号由 `app_meta` 里的默认账号 ID 决定。
 */
@Injectable()
export class CollectService {
    constructor(
        private readonly collectRepository: CollectRepository,
        private readonly appMetaRepository: AppMetaRepository,
    ) {}

    /**
     * 获取当前账号的所有收藏记录。
     * @returns {Promise<Database['collect']>} 收藏记录列表
     */
    async get(): Promise<Database['collect']> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            return [];
        }

        const rows = await this.collectRepository.findByAccountId(accountId);
        return rows.map((row) => ({
            id: row.id,
            name: row.name,
            path: row.path,
        }));
    }

    /**
     * 添加一条收藏记录。
     * @param {string} path - 需要收藏的路径
     * @returns {Promise<void>} 完成后不返回值
     */
    async add(path: string): Promise<void> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            throw new Error('当前没有选中的账号');
        }

        const last = await this.collectRepository.findLastByAccountId(accountId);
        await this.collectRepository.insert({
            accountId,
            name: path.split('/').filter((item) => !!item).at(-1) as string,
            path,
            position: (last?.position ?? -1) + 1,
        });
    }

    /**
     * 覆盖设置当前账号的收藏记录列表。
     * @param {Database['collect']} list - 新的收藏记录列表
     * @returns {Promise<void>} 完成后不返回值
     */
    async set(list: Database['collect']): Promise<void> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            throw new Error('当前没有选中的账号');
        }

        await this.collectRepository.replaceAll(accountId, list ?? []);
    }
}
