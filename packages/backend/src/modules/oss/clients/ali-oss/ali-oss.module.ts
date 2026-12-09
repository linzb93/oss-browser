import { Module } from '@nestjs/common';
import { AliOssService } from './ali-oss.service';

/**
 * 阿里云 OSS 客户端模块。
 *
 * 只提供与「当前选中账号」无关的通用能力（凭据校验、bucket 列表）；
 * 带状态的 OSS 操作见 `modules/oss` 的适配器。
 */
@Module({
    providers: [AliOssService],
    exports: [AliOssService],
})
export class AliOssModule {}
