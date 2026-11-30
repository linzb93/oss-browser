import { omit } from 'es-toolkit';
import { getDataSource, getDefaultAppId } from '../../infra/db';
import { defaultSetting } from '../../infra/db/defaults';
import { Setting, Template } from '../../infra/db/entities';
import { Database } from '../../types/api';
import * as settingService from '../setting/setting.service';
import * as utilService from '../util/util.service';

/**
 * 获取当前应用的所有模板列表（不包含内容字段）
 * @returns {Promise<Omit<Database['templates'][number], 'content'>[]>} 模板列表
 */
export async function getList(): Promise<Omit<Database['templates'][number], 'content'>[]> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        return [];
    }

    const rows = await getDataSource().getRepository(Template).find({
        where: { accountId },
        order: { position: 'ASC', id: 'ASC' },
        select: { id: true, name: true },
    });
    return rows.map((row) => omit(row, ['content', 'accountId', 'position']));
}

/**
 * 根据ID获取模板详细信息
 * @param {number} id - 模板ID
 * @returns {Promise<Database['templates'][number] | null>} 匹配的模板信息，未找到返回 null
 */
export async function getDetail(id: number): Promise<Database['templates'][number] | null> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        return null;
    }

    const row = await getDataSource().getRepository(Template).findOneBy({ accountId, id });
    if (!row) {
        return null;
    }
    return {
        id: row.id,
        name: row.name,
        content: row.content,
    };
}

/**
 * 添加新模板
 * @param {Database['templates'][number]} obj - 模板对象（包含名称和内容）
 * @returns {Promise<void>} 完成后不返回值
 */
export async function add(obj: Database['templates'][number]): Promise<void> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        throw new Error('当前没有选中的账号');
    }

    const dataSource = getDataSource();
    await dataSource.transaction(async (manager) => {
        const templateRepo = manager.getRepository(Template);
        const lastTemplate = await templateRepo.findOne({
            where: { accountId },
            order: { id: 'DESC' },
        });
        const lastPosition = await templateRepo.findOne({
            where: { accountId },
            order: { position: 'DESC' },
        });
        const count = await templateRepo.count({ where: { accountId } });

        const nextId = (lastTemplate?.id ?? 0) + 1;
        await templateRepo.insert({
            accountId,
            id: nextId,
            name: obj.name,
            content: obj.content,
            position: (lastPosition?.position ?? -1) + 1,
        });

        // 注意：必须在同一个事务里更新 setting，不能调用 settingService.set()，
        // 否则会在这个事务内部再开一个事务。
        if (count === 0) {
            const settingRepo = manager.getRepository(Setting);
            const setting = await settingRepo.findOneBy({ accountId });
            await settingRepo.save({
                ...defaultSetting,
                ...(setting ?? {}),
                accountId,
                copyTemplateId: nextId,
            });
        }
    });
}

/**
 * 修改现有模板
 * @param {Database['templates'][number]} obj - 包含更新信息的模板对象
 * @returns {Promise<void>} 完成后不返回值
 */
export async function edit(obj: Database['templates'][number]): Promise<void> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        throw new Error('当前没有选中的账号');
    }

    await getDataSource().getRepository(Template).update(
        { accountId, id: obj.id },
        { name: obj.name, content: obj.content },
    );
}

/**
 * 根据ID删除模板
 * @param {{ id: number }} params - 包含要删除模板ID的对象
 * @param {number} params.id - 模板ID
 * @returns {Promise<void>} 完成后不返回值
 */
export async function remove({ id }: { id: number }): Promise<void> {
    const accountId = await getDefaultAppId();
    if (!accountId) {
        throw new Error('当前没有选中的账号');
    }

    await getDataSource().getRepository(Template).delete({ accountId, id });
}

/**
 * 复制模板内容到剪贴板，自动替换宽高和URL占位符
 * @param {{ width: number; height: number; url: string }} data - 图片或文件的元数据
 * @param {number} data.width - 宽度
 * @param {number} data.height - 高度
 * @param {string} data.url - 链接地址
 * @returns {Promise<void>} 完成后不返回值
 */
export async function copy(data: { width: number; height: number; url: string }): Promise<void> {
    const userSetting = await settingService.get();
    const templateObj = await getDetail(userSetting.copyTemplateId);
    if (!templateObj) {
        throw new Error('未添加复制模板');
    }
    const width = userSetting.pixel === 2 ? parseInt((data.width / 2).toString()) : data.width;
    const height = userSetting.pixel === 2 ? parseInt((data.height / 2).toString()) : data.height;
    const result = templateObj.content
        .replace('${width}', width.toString())
        .replace('${height}', height.toString())
        .replace('${url}', data.url);
    utilService.copy(result);
}
