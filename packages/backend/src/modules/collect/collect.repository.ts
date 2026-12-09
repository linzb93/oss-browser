import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { type DataSource, type Repository } from 'typeorm';
import { CollectItem } from '@/infra/database/entities';
import { type Database } from '@/types/api';

/**
 * 收藏项的访问层。
 */
@Injectable()
export class CollectRepository {
    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        @InjectRepository(CollectItem) private readonly repository: Repository<CollectItem>,
    ) {}

    /**
     * 某个账号的全部收藏项，按 position 升序。
     * @param {number} accountId - 账号 ID
     * @returns {Promise<CollectItem[]>} 收藏项列表
     */
    async findByAccountId(accountId: number): Promise<CollectItem[]> {
        return await this.repository.find({
            where: { accountId },
            order: { position: 'ASC', id: 'ASC' },
        });
    }

    /**
     * 某个账号 position 最大的收藏项（用于追加时算出新位置）。
     * @param {number} accountId - 账号 ID
     * @returns {Promise<CollectItem | null>} 最后一个收藏项
     */
    async findLastByAccountId(accountId: number): Promise<CollectItem | null> {
        return await this.repository.findOne({
            where: { accountId },
            order: { position: 'DESC' },
        });
    }

    /**
     * 追加一条收藏项。
     * @param {Partial<CollectItem>} fields - 收藏项字段
     * @returns {Promise<void>}
     */
    async insert(fields: Partial<CollectItem>): Promise<void> {
        await this.repository.insert(fields);
    }

    /**
     * 用新列表整体覆盖某个账号的收藏项。
     *
     * 收藏列表是整体覆盖保存的，`id` 由数据库自增分配，这里只保留 `position` 表达的顺序。
     * @param {number} accountId - 账号 ID
     * @param {Database['collect']} list - 新的收藏项列表
     * @returns {Promise<void>}
     */
    async replaceAll(accountId: number, list: Database['collect']): Promise<void> {
        await this.dataSource.transaction(async (manager) => {
            const repo = manager.getRepository(CollectItem);
            await repo.delete({ accountId });

            if (!list.length) {
                return;
            }

            await repo.insert(
                list.map((item, index) => ({
                    accountId,
                    name: item.name ?? '',
                    path: item.path ?? '',
                    position: index,
                })),
            );
        });
    }
}
