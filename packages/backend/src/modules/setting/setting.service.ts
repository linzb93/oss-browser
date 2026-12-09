import { Injectable } from '@nestjs/common';
import { AppMetaRepository } from '@/infra/database/app-meta.repository';
import { defaultSetting } from '@/infra/database/defaults';
import { type Database } from '@/types/api';
import { SettingRepository } from './setting.repository';

/**
 * 用户设置管理。
 *
 * 设置是按账号存的，账号由 `app_meta` 里的默认账号 ID 决定；
 * 没有选中账号或还没有设置行时一律返回默认值。
 */
@Injectable()
export class SettingService {
    constructor(
        private readonly settingRepository: SettingRepository,
        private readonly appMetaRepository: AppMetaRepository,
    ) {}

    /**
     * 获取当前账号的设置信息。
     * @returns {Promise<Database['setting']>} 用户设置对象
     */
    async get(): Promise<Database['setting']> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            return { ...defaultSetting };
        }

        const row = await this.settingRepository.findByAccountId(accountId);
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
     * 更新当前账号的设置。
     * @param {Partial<Database['setting']>} data - 要更新的设置数据
     * @returns {Promise<void>}
     */
    async set(data: Partial<Database['setting']>): Promise<void> {
        const accountId = await this.appMetaRepository.getDefaultAppId();
        if (!accountId) {
            return;
        }
        await this.settingRepository.saveForAccount(accountId, data);
    }

    /**
     * 单独设置主页路径。
     * @param {string} url - 新的主页路径
     * @returns {Promise<void>}
     */
    async setHome(url: string): Promise<void> {
        await this.set({ homePath: url });
    }
}
