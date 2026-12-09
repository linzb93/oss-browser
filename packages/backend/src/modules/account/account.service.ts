import { Injectable } from '@nestjs/common';
import { type Database } from '@/types/api';
import { AliOssService } from '../oss/clients/ali-oss/ali-oss.service';
import { AppMetaRepository } from '../app-meta/app-meta.repository';
import { AccountRepository } from './account.repository';
import { AccountEventsService } from './account.events';

/**
 * 账号入参：新增时没有 id，编辑时带 id，其余字段允许缺省（服务内会补默认值）。
 */
export type AccountInput = Partial<Database['accounts'][number]>;

/**
 * 把数据库账号行转换成对外的账号结构。
 * @param {Account} row - 账号行
 * @returns {Database['accounts'][number]} 账号信息
 */
function toAccountItem(row: {
    id: number;
    platform: number | null;
    name: string | null;
    domain: string;
    region: string;
    accessKeyId: string;
    accessKeySecret: string;
    bucket: string;
}): Database['accounts'][number] {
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
 * @param {AccountInput} params - 账号信息
 * @returns {Partial<Account>} 可写入账号行的字段
 */
function toAccountFields(params: AccountInput): Record<string, unknown> {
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
 * 账号业务服务。
 *
 * 默认账号 ID 存在 `app_meta` 表里，切换账号 / 保存账号都会改写它，
 * 并通过 `AccountEventsService` 通知订阅方（OSS 适配器重新初始化）。
 */
@Injectable()
export class AccountService {
    constructor(
        private readonly accountRepository: AccountRepository,
        private readonly appMetaRepository: AppMetaRepository,
        private readonly aliOssService: AliOssService,
        private readonly accountEvents: AccountEventsService,
    ) {}

    /**
     * 读取所有账户信息列表。
     * @returns {Promise<Database['accounts']>} 账户信息列表
     */
    async getList(): Promise<Database['accounts']> {
        const rows = await this.accountRepository.findAll();
        return rows.map(toAccountItem);
    }

    /**
     * 根据 ID 获取指定账户信息。
     * @param {number} id - 账户 ID
     * @returns {Promise<Database['accounts'][number] | undefined>} 匹配的账户信息，未找到则返回 undefined
     */
    async getItem(id: number): Promise<Database['accounts'][number] | undefined> {
        const row = await this.accountRepository.findById(id);
        return row ? toAccountItem(row) : undefined;
    }

    /**
     * 保存或更新账户信息（保存前先校验密钥是否可用）。
     * @param {AccountInput} params - 账户信息参数
     * @returns {Promise<void>} 完成后不返回值
     */
    async save(params: AccountInput): Promise<void> {
        await this.aliOssService.validate(params as Database['accounts'][number]);
        const fields = toAccountFields(params);

        if (params.id) {
            const existing = await this.accountRepository.findById(params.id);
            if (existing) {
                await this.accountRepository.update(params.id, fields);
                return;
            }
        }

        await this.accountRepository.createWithDefaults(fields);
    }

    /**
     * 获取默认账号 ID。
     * @returns {Promise<number>} 默认账号 ID
     */
    async getDefaultAppId(): Promise<number> {
        return await this.appMetaRepository.getDefaultAppId();
    }

    /**
     * 设置默认账号 ID，并通知订阅方重新初始化 OSS。
     * @param {number} id - 账号 ID
     * @returns {Promise<void>} 完成后不返回值
     */
    async setDefaultAppId(id: number): Promise<void> {
        await this.appMetaRepository.setDefaultAppId(Number(id));
        if (id) {
            this.accountEvents.emitDefaultChanged(Number(id));
        }
    }

    /**
     * 根据 ID 删除账户信息。
     * @param {number} id - 账户 ID
     * @returns {Promise<void>} 完成后不返回值
     */
    async remove(id: number): Promise<void> {
        await this.accountRepository.remove(id);
    }

    /**
     * 获取当前默认账户。
     * @returns {Promise<Database['accounts'][number]>} 当前默认账户，未设置时返回空对象
     */
    async getCurrentAccount(): Promise<Database['accounts'][number]> {
        const id = await this.appMetaRepository.getDefaultAppId();
        if (!id) {
            return {} as Database['accounts'][number];
        }
        const row = await this.accountRepository.findById(id);
        return row ? toAccountItem(row) : ({} as Database['accounts'][number]);
    }

    /**
     * 设置当前账户（只切换默认账号，OSS 初始化由事件订阅完成）。
     * @param {AccountInput} account - 账户信息
     * @returns {Promise<void>} 完成后不返回值
     */
    async setCurrentAccount(account: AccountInput): Promise<void> {
        const id = Number(account.id) || 0;
        await this.appMetaRepository.setDefaultAppId(id);
        this.accountEvents.emitCurrentChanged(id);
    }
}
