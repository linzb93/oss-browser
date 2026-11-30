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
    let id = Date.now().toString();
    const exists = await repo.findOneBy({ accountId, id });
    if (exists) {
        id = `${id}-${Math.random().toString(36).slice(2, 8)}`;
    }

    const last = await repo.findOne({
        where: { accountId },
        order: { position: 'DESC' },
    });

    await repo.insert({
        accountId,
        id,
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

        const usedIds = new Set<string>();
        const rows = list.map((item, index) => {
            let id = item.id || `${Date.now()}-${index}`;
            while (usedIds.has(id)) {
                id = `${id}-${index}-${Math.random().toString(36).slice(2, 8)}`;
            }
            usedIds.add(id);
            return {
                accountId,
                id,
                name: item.name ?? '',
                path: item.path ?? '',
                position: index,
            };
        });
        await repo.insert(rows);
    });
}
