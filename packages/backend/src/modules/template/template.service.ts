import { Injectable } from '@nestjs/common';
import { AppMetaRepository } from '@/infra/database/app-meta.repository';
import { type Database } from '@/types/api';
import { SettingService } from '../setting/setting.service';
import { UtilService } from '../util/util.service';
import { TemplateRepository } from './template.repository';

/**
 * 复制模板（复制样式）管理。
 *
 * 模板按账号隔离；「复制样式」会读取设置里选中的模板，把宽高与地址替换进模板内容后写入剪贴板。
 */
@Injectable()
export class TemplateService {
    constructor(
        private readonly templateRepository: TemplateRepository,
        private readonly appMetaRepository: AppMetaRepository,
        private readonly settingService: SettingService,
        private readonly utilService: UtilService,
    ) {}

    /**
     * 获取当前账号的所有模板列表（不包含内容字段）。
     * @returns {Promise<Omit<Database['templates'][number], 'content'>[]>} 模板列表
     */
    async getList(): Promise<Omit<Database['templates'][number], 'content'>[]> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            return [];
        }

        const rows = await this.templateRepository.findList(accountId);
        return rows.map((row) => ({
            id: row.id,
            name: row.name,
        }));
    }

    /**
     * 根据 ID 获取模板详细信息。
     * @param {number} id - 模板 ID
     * @returns {Promise<Database['templates'][number] | null>} 匹配的模板信息，未找到返回 null
     */
    async getDetail(id: number): Promise<Database['templates'][number] | null> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            return null;
        }

        const row = await this.templateRepository.findDetail(accountId, id);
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
     * 添加新模板。
     * @param {{ name: string; content: string }} data - 模板名称与内容
     * @returns {Promise<void>} 完成后不返回值
     */
    async add(data: { name: string; content: string }): Promise<void> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            throw new Error('当前没有选中的账号');
        }

        await this.templateRepository.create(accountId, {
            name: data.name,
            content: data.content,
        });
    }

    /**
     * 修改现有模板。
     * @param {{ id: number; name?: string; content?: string }} data - 模板信息
     * @returns {Promise<void>} 完成后不返回值
     */
    async edit(data: { id: number; name?: string; content?: string }): Promise<void> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            throw new Error('当前没有选中的账号');
        }

        await this.templateRepository.update(accountId, data.id, {
            name: data.name,
            content: data.content,
        });
    }

    /**
     * 根据 ID 删除模板。
     * @param {{ id: number }} data - 包含要删除模板 ID 的对象
     * @returns {Promise<void>} 完成后不返回值
     */
    async remove(data: { id: number }): Promise<void> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            throw new Error('当前没有选中的账号');
        }

        await this.templateRepository.remove(accountId, data.id);
    }

    /**
     * 复制模板内容到剪贴板，自动替换宽高和 URL 占位符。
     * @param {{ width: number; height: number; url: string }} data - 图片或文件的元数据
     * @returns {Promise<void>} 完成后不返回值
     */
    async copy(data: { width: number; height: number; url: string }): Promise<void> {
        const userSetting = await this.settingService.get();
        const templateObj = await this.getDetail(userSetting.copyTemplateId);
        if (!templateObj) {
            throw new Error('未添加复制模板');
        }
        const width = userSetting.pixel === 2 ? parseInt((data.width / 2).toString()) : data.width;
        const height = userSetting.pixel === 2 ? parseInt((data.height / 2).toString()) : data.height;
        const result = templateObj.content
            .replace('${width}', width.toString())
            .replace('${height}', height.toString())
            .replace('${url}', data.url);
        this.utilService.copy(result);
    }
}
