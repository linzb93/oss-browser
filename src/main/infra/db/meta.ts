import { type EntityManager } from 'typeorm';
import { AppMeta } from './entities';

/** 默认账号在 app_meta 中的键名 */
const DEFAULT_APP_ID_KEY = 'defaultAppId';

/**
 * 读取全局元数据。
 * @param {EntityManager} manager - TypeORM 实体管理器（事务内外均可）
 * @param {string} key - 键名
 * @returns {Promise<string | null>} 值，不存在时返回 null
 */
export async function getMeta(manager: EntityManager, key: string): Promise<string | null> {
    const row = await manager.getRepository(AppMeta).findOneBy({ key });
    return row?.value ?? null;
}

/**
 * 写入全局元数据（不存在则插入）。
 * @param {EntityManager} manager - TypeORM 实体管理器
 * @param {string} key - 键名
 * @param {string} value - 值
 * @returns {Promise<void>}
 */
export async function setMeta(manager: EntityManager, key: string, value: string): Promise<void> {
    await manager.getRepository(AppMeta).save({ key, value });
}

/**
 * 读取默认账号 ID。
 * @param {EntityManager} manager - TypeORM 实体管理器
 * @returns {Promise<number>} 默认账号 ID，未设置时返回 0
 */
export async function getDefaultAppId(manager: EntityManager): Promise<number> {
    const value = await getMeta(manager, DEFAULT_APP_ID_KEY);
    const id = Number(value);
    return Number.isFinite(id) ? id : 0;
}

/**
 * 设置默认账号 ID。
 * @param {EntityManager} manager - TypeORM 实体管理器
 * @param {number} id - 账号 ID
 * @returns {Promise<void>}
 */
export async function setDefaultAppId(manager: EntityManager, id: number): Promise<void> {
    await setMeta(manager, DEFAULT_APP_ID_KEY, String(id));
}
