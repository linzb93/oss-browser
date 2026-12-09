import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, type Repository } from 'typeorm';
import { AppMeta } from './app-meta.entity';

/** 默认账号在 app_meta 中的键名 */
const DEFAULT_APP_ID_KEY = 'defaultAppId';

/**
 * 全局键值配置（app_meta 表）的访问层。
 *
 * 事务内外通用：传入 `manager` 时使用该事务的实体管理器，
 * 保证“删账号 + 清默认 ID”这类操作在同一个事务里完成。
 */
@Injectable()
export class AppMetaRepository {
    constructor(
        @InjectRepository(AppMeta)
        private readonly repository: Repository<AppMeta>,
    ) {}

    /**
     * 读取全局元数据。
     * @param {string} key - 键名
     * @param {EntityManager} [manager] - 事务内的实体管理器
     * @returns {Promise<string | null>} 值，不存在时返回 null
     */
    async get(key: string, manager?: EntityManager): Promise<string | null> {
        const repo = this.resolve(manager);
        const row = await repo.findOneBy({ key });
        return row?.value ?? null;
    }

    /**
     * 写入全局元数据（不存在则插入）。
     * @param {string} key - 键名
     * @param {string} value - 值
     * @param {EntityManager} [manager] - 事务内的实体管理器
     * @returns {Promise<void>}
     */
    async set(key: string, value: string, manager?: EntityManager): Promise<void> {
        await this.resolve(manager).save({ key, value });
    }

    /**
     * 读取默认账号 ID。
     * @param {EntityManager} [manager] - 事务内的实体管理器
     * @returns {Promise<number>} 默认账号 ID，未设置时返回 0
     */
    async getDefaultAppId(manager?: EntityManager): Promise<number> {
        const value = await this.get(DEFAULT_APP_ID_KEY, manager);
        const id = Number(value);
        return Number.isFinite(id) ? id : 0;
    }

    /**
     * 设置默认账号 ID。
     * @param {number} id - 账号 ID，0 表示清空
     * @param {EntityManager} [manager] - 事务内的实体管理器
     * @returns {Promise<void>}
     */
    async setDefaultAppId(id: number, manager?: EntityManager): Promise<void> {
        await this.set(DEFAULT_APP_ID_KEY, String(id), manager);
    }

    /**
     * 取当前应使用的仓库实例。
     * @param {EntityManager} [manager] - 事务内的实体管理器
     * @returns {Repository<AppMeta>} 实体仓库
     */
    private resolve(manager?: EntityManager): Repository<AppMeta> {
        return manager ? manager.getRepository(AppMeta) : this.repository;
    }
}
