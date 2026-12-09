import { Injectable } from '@nestjs/common';
import { AliOssClient, type OssConfig } from '@/infra/ali-oss';
import { type Database } from '@/types/api';

/**
 * bucket 列表项。
 */
export interface BucketItem {
    /**
     * bucket 名称
     */
    name: string;
}

/**
 * 阿里云 OSS 的通用能力（与当前选中的适配器实例无关）。
 *
 * 主要用于「保存账号前校验密钥是否可用」以及渲染层拉取 bucket 列表，
 * 这两件事都是拿临时凭据新建一个客户端，不依赖当前账号的适配器状态。
 */
@Injectable()
export class AliOssService {
    /**
     * 用给定的凭据拉取 bucket 列表。
     * @param {OssConfig} options - OSS 客户端配置（区域 + 密钥）
     * @returns {Promise<BucketItem[]>} bucket 列表
     */
    async getBuckets(options: OssConfig): Promise<BucketItem[]> {
        const client = new AliOssClient(options);
        try {
            const ret = await client.listBuckets();
            return ret.buckets.map((item) => ({
                name: item.name,
            }));
        } catch {
            throw new Error('error');
        }
    }

    /**
     * 校验账号凭据是否可用（保存账号前调用）。
     * @param {Database['accounts'][number]} account - 待校验的账号信息
     * @returns {Promise<BucketItem[]>} 该账号下的 bucket 列表
     */
    async validate(account: Database['accounts'][number]): Promise<BucketItem[]> {
        return await this.getBuckets(account);
    }
}
