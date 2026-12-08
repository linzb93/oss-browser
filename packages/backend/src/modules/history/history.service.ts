import { join, basename } from 'node:path';
import dayjs from 'dayjs';
import { In } from 'typeorm';
import slash from 'slash';
import { getDataSource, getDefaultAppId } from '../../infra/db';
import { History } from '../../infra/db/entities';
import { IPage } from '../../types/vo';
import { ossEvents } from '../oss/oss.repository';
import { Database } from '../../types/api';

// 定义历史记录项结构
type HistoryItem = Database['history'][number];

/** 历史记录的保留天数，启动时清理更早的记录 */
export const RETENTION_DAYS = 15;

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
        order: { id: 'DESC' },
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
                path,
                createTime: now,
            })),
        );
}

/**
 * 按 id 从历史记录中移除项目
 * @param {number[]} ids - 要移除的历史记录 id 列表
 * @returns {Promise<void>} 完成后不返回值
 */
export async function remove(ids: number[]): Promise<void> {
    const idList = ids.filter((id) => Number.isFinite(id));
    if (!idList.length) {
        return;
    }

    const accountId = await getDefaultAppId();
    if (!accountId) {
        return;
    }

    await getDataSource().getRepository(History).delete({ accountId, id: In(idList) });
}

/**
 * 按 OSS 路径从历史记录中移除项目（删除 OSS 文件后同步清理）
 * @param {string[]} paths - 要移除的对象 key 列表
 * @returns {Promise<void>} 完成后不返回值
 */
export async function removeByPaths(paths: string[]): Promise<void> {
    const pathList = paths.filter((item) => !!item);
    if (!pathList.length) {
        return;
    }

    const accountId = await getDefaultAppId();
    if (!accountId) {
        return;
    }

    await getDataSource().getRepository(History).delete({ accountId, path: In(pathList) });
}

/**
 * 清理超过保留期的历史记录。
 *
 * `create_time` 统一按 `YYYY-MM-DD HH:mm:ss` 写入，因此可以直接做字符串比较；
 * `create_time` 为空的历史数据（历史遗留）不参与清理。
 * @param {number} [days] - 保留天数，默认 {@link RETENTION_DAYS}
 * @returns {Promise<number>} 删除的行数
 */
export async function cleanExpired(days: number = RETENTION_DAYS): Promise<number> {
    const cutoff = dayjs().subtract(days, 'day').format('YYYY-MM-DD HH:mm:ss');
    const result = await getDataSource()
        .getRepository(History)
        .createQueryBuilder()
        .delete()
        .where("create_time <> '' AND create_time < :cutoff", { cutoff })
        .execute();
    return result.affected ?? 0;
}

/**
 * 初始化历史服务监听器
 */
export function init(): void {
    ossEvents.on('add', (params: { prefix: string; names: string }) => {
        add(params).catch(console.error);
    });
    ossEvents.on('remove', (paths: string) => {
        removeByPaths(paths.split(',')).catch(console.error);
    });
}
