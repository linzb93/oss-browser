import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { type DataSource, type Repository } from 'typeorm';
import { AppMetaRepository } from '../app-meta/app-meta.repository';
import { defaultSetting } from '../setting/defaults';
import { Setting } from '../setting/setting.entity';
import { Account } from './account.entity';

/**
 * 账号表的访问层。
 *
 * 新增账号要同时写入「账号行 + 默认设置行 + 默认账号 ID」，三者放在同一个事务里，
 * 避免中途失败留下半个账号。
 */
@Injectable()
export class AccountRepository {
    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        @InjectRepository(Account) private readonly repository: Repository<Account>,
        private readonly appMetaRepository: AppMetaRepository,
    ) {}

    /**
     * 全部账号，按 id 升序。
     * @returns {Promise<Account[]>} 账号行列表
     */
    async findAll(): Promise<Account[]> {
        return await this.repository.find({ order: { id: 'ASC' } });
    }

    /**
     * 按 id 查询账号。
     * @param {number} id - 账号 ID
     * @returns {Promise<Account | null>} 账号行，未找到返回 null
     */
    async findById(id: number): Promise<Account | null> {
        return await this.repository.findOneBy({ id });
    }

    /**
     * 更新账号字段。
     * @param {number} id - 账号 ID
     * @param {Partial<Account>} fields - 要更新的字段
     * @returns {Promise<void>}
     */
    async update(id: number, fields: Partial<Account>): Promise<void> {
        await this.repository.update({ id }, fields);
    }

    /**
     * 新增账号，并写入默认设置与默认账号 ID。
     * @param {Partial<Account>} fields - 账号字段
     * @returns {Promise<Account>} 新建的账号行
     */
    async createWithDefaults(fields: Partial<Account>): Promise<Account> {
        return await this.dataSource.transaction(async (manager) => {
            const accountRepo = manager.getRepository(Account);
            const created = await accountRepo.save(accountRepo.create(fields));
            const settingRepo = manager.getRepository(Setting);
            await settingRepo.save(
                settingRepo.create({
                    accountId: created.id,
                    ...defaultSetting,
                }),
            );
            await this.appMetaRepository.setDefaultAppId(created.id, manager);
            return created;
        });
    }

    /**
     * 删除账号；若删掉的是默认账号，同时清空默认 ID。
     * @param {number} id - 账号 ID
     * @returns {Promise<void>}
     */
    async remove(id: number): Promise<void> {
        await this.dataSource.transaction(async (manager) => {
            await manager.getRepository(Account).delete({ id });
            // 删除的是当前默认账号时清空默认 ID，避免重启后指向不存在的账号
            const currentId = await this.appMetaRepository.getDefaultAppId(manager);
            if (currentId === id) {
                await this.appMetaRepository.setDefaultAppId(0, manager);
            }
        });
    }
}
