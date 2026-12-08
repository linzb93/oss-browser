import {
    getDataSource,
    getDefaultAppId as readDefaultAppId,
    setDefaultAppId as writeDefaultAppId,
} from '../../infra/db';
import { defaultSetting } from '../../infra/db/defaults';
import { Account, Setting } from '../../infra/db/entities';
import { getDefaultAppId as getMetaDefaultAppId, setDefaultAppId as setMetaDefaultAppId } from '../../infra/db/meta';
import { Database } from '../../types/api';
import { validate } from '@/main/modules/oss/oss.service';
import * as ossService from '@/main/modules/oss/oss.service';
import { accountEvents } from './events';

/**
 * 把数据库账号行转换成对外的账号结构。
 * @param {Account} row - 账号行
 * @returns {Database['accounts'][number]} 账号信息
 */
function toAccountItem(row: Account): Database['accounts'][number] {
    return {
        id: row.id,
        platform: row.platform ?? undefined,
        name: row.name ?? undefined,
        domain: row.domain,
        region: row.region,
        accessKeyId: row.accessKeyId,
        accessKeySecret: row.accessKeySecret,
        bucket: row.bucket,
    };
}

/**
 * 把对外账号结构转换成可写入的字段。
 * @param {Database['accounts'][number]} params - 账号信息
 * @returns {Partial<Account>} 可写入账号行的字段
 */
function toAccountFields(params: Database['accounts'][number]): Partial<Account> {
    return {
        platform: params.platform ?? null,
        name: params.name ?? null,
        domain: params.domain ?? '',
        region: params.region ?? '',
        accessKeyId: params.accessKeyId ?? '',
        accessKeySecret: params.accessKeySecret ?? '',
        bucket: params.bucket ?? '',
    };
}

/**
 * 读取所有账户信息列表
 * @returns {Promise<Database['accounts']>} 账户信息列表
 */
export async function getList(): Promise<Database['accounts']> {
    const rows = await getDataSource().getRepository(Account).find({
        order: { id: 'ASC' },
    });
    return rows.map(toAccountItem);
}

/**
 * 根据ID获取指定账户信息
 * @param {number} id - 账户ID
 * @returns {Promise<Database['accounts'][number] | undefined>} 匹配的账户信息，未找到则返回 undefined
 */
export async function getItem(id: number): Promise<Database['accounts'][number] | undefined> {
    const row = await getDataSource().getRepository(Account).findOneBy({ id });
    return row ? toAccountItem(row) : undefined;
}

/**
 * 保存或更新账户信息
 * @param {Database['accounts'][number]} params - 账户信息参数
 * @returns {Promise<void>} 完成后不返回值
 */
export async function save(params: Database['accounts'][number]): Promise<void> {
    await validate(params);
    const dataSource = getDataSource();

    await dataSource.transaction(async (manager) => {
        const accountRepo = manager.getRepository(Account);
        const fields = toAccountFields(params);

        if (params.id) {
            const existing = await accountRepo.findOneBy({ id: params.id });
            if (existing) {
                await accountRepo.update({ id: params.id }, fields);
                return;
            }
        }

        const created = await accountRepo.save(accountRepo.create(fields));
        await manager.getRepository(Setting).save({
            accountId: created.id,
            ...defaultSetting,
        });
        await setMetaDefaultAppId(manager, created.id);
    });
}

/**
 * 获取默认应用ID
 * @returns {Promise<number>} 默认应用ID
 */
export const getDefaultAppId = async (): Promise<number> => {
    return await readDefaultAppId();
};

/**
 * 设置默认应用ID并初始化OSS服务
 * @param {number} id - 应用ID
 * @returns {Promise<void>} 完成后不返回值
 */
export const setDefaultAppId = async (id: number): Promise<void> => {
    await writeDefaultAppId(Number(id));
    if (id) {
        await ossService.init();
    }
};

/**
 * 根据ID删除账户信息
 * @param {number} id - 账户ID
 * @returns {Promise<void>} 完成后不返回值
 */
export const remove = async (id: number): Promise<void> => {
    const dataSource = getDataSource();
    await dataSource.transaction(async (manager) => {
        await manager.getRepository(Account).delete({ id });
        // 删除的是当前默认账号时清空默认 ID，避免重启后指向不存在的账号。
        const currentId = await getMetaDefaultAppId(manager);
        if (currentId === id) {
            await setMetaDefaultAppId(manager, 0);
        }
    });
};

/**
 * 获取当前默认账户
 * @returns {Promise<Database['accounts'][number]>} 当前默认账户
 */
export const getCurrentAccount = async (): Promise<Database['accounts'][number]> => {
    const id = await readDefaultAppId();
    if (!id) {
        return {} as Database['accounts'][number];
    }
    const row = await getDataSource().getRepository(Account).findOneBy({ id });
    return row ? toAccountItem(row) : ({} as Database['accounts'][number]);
};

/**
 * 设置当前账户（只切换默认账号，OSS 初始化由事件订阅完成）
 * @param {Database['accounts'][number]} account - 账户信息
 * @returns {Promise<void>} 完成后不返回值
 */
export const setCurrentAccount = async (account: Database['accounts'][number]): Promise<void> => {
    await writeDefaultAppId(account.id);
    accountEvents.emit('set-current');
};
