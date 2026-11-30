import { join, basename } from 'node:path';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { In } from 'typeorm';
import slash from 'slash';
import { getDataSource, getDefaultAppId } from '../../infra/db';
import { History } from '../../infra/db/entities';
import { IPage } from '../../types/vo';
import { ossEvents } from '../oss/oss.repository';
import { Database } from '../../types/api';

// 定义历史记录项结构
type HistoryItem = Database['history'][number];

/**
 * 从数据库获取分页的历史记录列表（按写入顺序倒序）
 * @param {IPage} param - 分页参数
 * @returns {Promise<{ list: HistoryItem[]; totalCount: number }>} 当前页数据与总数
 */
export async function get(param: IPage): Promise<{ list: HistoryItem[]; totalCount: number }> {
    const accountId = await getDefaultAppId();
    const { pageIndex, pageSize } = param;

    if (!accountId || pageSize <= 0 || pageIndex <= 0) {
        return {
            list: [],
            totalCount: 0,
        };
    }

    const [rows, totalCount] = await getDataSource().getRepository(History).findAndCount({
        where: { accountId },
        order: { seq: 'DESC' },
        skip: (pageIndex - 1) * pageSize,
        take: pageSize,
    });

    return {
        list: rows.map((row) => ({
            id: row.id,
            path: row.path,
            createTime: row.createTime,
        })),
        totalCount,
    };
}

/**
 * 添加项目到历史记录
 * @param {{ prefix: string; names: string }} data - 包含前缀和逗号分隔名称的数据
 * @returns {Promise<void>} 完成后不返回值
 */
export async function add(data: { prefix: string; names: string }): Promise<void> {
    const list = data.names
        .split(',')
        .filter((item) => !!item && !item.endsWith('/'))
        .map((item) => slash(join(data.prefix, basename(item))));

    if (!list.length) {
        return;
    }

    const accountId = await getDefaultAppId();
    if (!accountId) {
        throw new Error('当前没有选中的账号');
    }

    const now = dayjs().format('YYYY-MM-DD HH:mm:ss');
    await getDataSource()
        .getRepository(History)
        .insert(
            list.map((path) => ({
                accountId,
                id: uuidv4(),
                path,
                createTime: now,
            })),
        );
}

/**
 * 从历史记录中移除项目（支持按 ID 或按路径删除）
 * @param {string | string[]} ids - 要移除的 ID 或路径数组
 * @returns {Promise<void>} 完成后不返回值
 */
export async function remove(ids: string | string[]): Promise<void> {
    const idsArray = Array.isArray(ids) ? ids : [ids];
    if (!idsArray.length) {
        return;
    }

    const accountId = await getDefaultAppId();
    if (!accountId) {
        return;
    }

    const repo = getDataSource().getRepository(History);
    await repo.delete({ accountId, id: In(idsArray) });
    await repo.delete({ accountId, path: In(idsArray) });
}

/**
 * 初始化历史服务监听器
 */
export function init(): void {
    ossEvents.on('add', (params: { prefix: string; names: string }) => {
        add(params).catch(console.error);
    });
    ossEvents.on('remove', (path: string) => {
        remove([path]).catch(console.error);
    });
}
