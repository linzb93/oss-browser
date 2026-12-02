import { getDataSource, getDefaultAppId } from '../../infra/db';
import { defaultSetting } from '../../infra/db/defaults';
import { Setting } from '../../infra/db/entities';
import { type Database } from '../../types/api';

/**
 * 用户设置管理
 */

/**
 * 获取当前用户的设置信息
 * 如果数据库中没有当前账号的设置行，则返回默认值
 * @returns {Promise<Database['setting']>} 用户设置对象
 */
export async function get(): Promise<Database['setting']> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        return { ...defaultSetting };
    }

    const row = await getDataSource().getRepository(Setting).findOneBy({ accountId });
    if (!row) {
        return { ...defaultSetting };
    }

    return {
        pixel: row.pixel as Database['setting']['pixel'],
        previewType: row.previewType as Database['setting']['previewType'],
        homePath: row.homePath,
        copyTemplateId: row.copyTemplateId,
        copyWorkflowId: row.copyWorkflowId,
        deleteSourceFile: row.deleteSourceFile,
        askDeleteSourceFile: row.askDeleteSourceFile,
    };
}

/**
 * 更新用户设置
 * @param {Partial<Database['setting']>} data - 要更新的设置数据
 * @returns {Promise<void>}
 */
export async function set(data: Partial<Database['setting']>): Promise<void> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        return;
    }

    const dataSource = getDataSource();
    await dataSource.transaction(async (manager) => {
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

/**
 * 单独设置主页路径
 * @param {string} url - 新的主页路径 URL
 * @returns {Promise<void>}
 */
export async function setHome(url: string): Promise<void> {
    await set({ homePath: url });
}
