import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { type DataSource, type Repository } from 'typeorm';
import { defaultSetting } from '@/infra/database/defaults';
import { Setting } from '@/infra/database/entities';
import { type Database } from '@/types/api';

/**
 * 账号级设置的访问层，每个账号一行。
 */
@Injectable()
export class SettingRepository {
    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        @InjectRepository(Setting) private readonly repository: Repository<Setting>,
    ) {}

    /**
     * 按账号查询设置行。
     * @param {number} accountId - 账号 ID
     * @returns {Promise<Setting | null>} 设置行，未创建时返回 null
     */
    async findByAccountId(accountId: number): Promise<Setting | null> {
        return await this.repository.findOneBy({ accountId });
    }

    /**
     * 覆盖保存某个账号的设置（不存在则新建）。
     * @param {number} accountId - 账号 ID
     * @param {Partial<Database['setting']>} data - 要更新的设置项
     * @returns {Promise<void>}
     */
    async saveForAccount(accountId: number, data: Partial<Database['setting']>): Promise<void> {
        await this.dataSource.transaction(async (manager) => {
            const repo = manager.getRepository(Setting);
            const existing = await repo.findOneBy({ accountId });
            // 用 create 而不是对象字面量：id 由数据库自增，已有行则带上 id 走更新
            const next = repo.create({
                ...defaultSetting,
                ...(existing ?? {}),
                ...data,
                accountId,
            });
            await repo.save(next);
        });
    }
}
