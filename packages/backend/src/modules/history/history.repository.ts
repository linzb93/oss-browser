import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, type Repository } from 'typeorm';
import { History } from '@/infra/database/entities';

/**
 * 上传历史的访问层。
 */
@Injectable()
export class HistoryRepository {
    constructor(
        @InjectRepository(History)
        private readonly repository: Repository<History>,
    ) {}

    /**
     * 分页查询某个账号的历史记录（按写入顺序倒序）。
     * @param {number} accountId - 账号 ID
     * @param {number} pageIndex - 页码，从 1 开始
     * @param {number} pageSize - 每页条数
     * @returns {Promise<[History[], number]>} 当前页数据与总数
     */
    async findAndCount(accountId: number, pageIndex: number, pageSize: number): Promise<[History[], number]> {
        return await this.repository.findAndCount({
            where: { accountId },
            order: { id: 'DESC' },
            skip: (pageIndex - 1) * pageSize,
            take: pageSize,
        });
    }

    /**
     * 批量写入历史记录。
     * @param {Partial<History>[]} rows - 历史记录行
     * @returns {Promise<void>}
     */
    async insertMany(rows: Partial<History>[]): Promise<void> {
        await this.repository.insert(rows);
    }

    /**
     * 按 id 批量删除某个账号的历史记录。
     * @param {number} accountId - 账号 ID
     * @param {number[]} ids - 历史记录 id 列表
     * @returns {Promise<void>}
     */
    async deleteByIds(accountId: number, ids: number[]): Promise<void> {
        await this.repository.delete({ accountId, id: In(ids) });
    }

    /**
     * 按对象 key 批量删除某个账号的历史记录。
     * @param {number} accountId - 账号 ID
     * @param {string[]} paths - 对象 key 列表
     * @returns {Promise<void>}
     */
    async deleteByPaths(accountId: number, paths: string[]): Promise<void> {
        await this.repository.delete({ accountId, path: In(paths) });
    }

    /**
     * 清理创建时间早于截止时间的记录。
     * @param {string} cutoff - 截止时间，格式 `YYYY-MM-DD HH:mm:ss`
     * @returns {Promise<number>} 删除的行数
     */
    async cleanExpired(cutoff: string): Promise<number> {
        const result = await this.repository
            .createQueryBuilder()
            .delete()
            .where("create_time <> '' AND create_time < :cutoff", { cutoff })
            .execute();
        return result.affected ?? 0;
    }
}
