import { getDataSource, getDefaultAppId } from '../../infra/db';
import { CollectItem } from '../../infra/db/entities';
import { Database } from '../../types/api';

/**
 * 获取当前默认应用的所有收藏记录
 * @returns {Promise<Database['collect']>} 收藏记录列表
 */
export async function get(): Promise<Database['collect']> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        return [];
    }

    const rows = await getDataSource().getRepository(CollectItem).find({
        where: { accountId },
        order: { position: 'ASC', id: 'ASC' },
    });
    return rows.map((row) => ({
        id: row.id,
        name: row.name,
        path: row.path,
    }));
}

/**
 * 添加一条收藏记录
 * @param {string} data - 需要收藏的路径
 * @returns {Promise<void>} 完成后不返回值
 */
export async function add(data: string): Promise<void> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        throw new Error('当前没有选中的账号');
    }

    const repo = getDataSource().getRepository(CollectItem);
    const last = await repo.findOne({
        where: { accountId },
        order: { position: 'DESC' },
    });

    await repo.insert({
        accountId,
        name: data
            .split('/')
            .filter((item) => !!item)
            .at(-1) as string,
        path: data,
        position: (last?.position ?? -1) + 1,
    });
}

/**
 * 覆盖设置当前应用的收藏记录列表
 *
 * 收藏列表是整体覆盖保存的，`id` 由数据库自增分配（全局唯一、从 1 开始），
 * 这里只保留 `position` 表达的顺序，不再沿用渲染层传来的 id。
 * @param {Database['collect']} list - 新的收藏记录列表
 * @returns {Promise<void>} 完成后不返回值
 */
export async function set(list: Database['collect']): Promise<void> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        throw new Error('当前没有选中的账号');
    }

    const dataSource = getDataSource();
    await dataSource.transaction(async (manager) => {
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
