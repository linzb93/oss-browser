import { Module } from '@nestjs/common';
import { AliOssService } from './ali-oss.service';

/**
 * 阿里云 OSS 基础设施模块。
 *
 * 只提供与「当前选中账号」无关的通用能力；带状态的 OSS 操作见 `modules/oss`。
 */
@Module({
    providers: [AliOssService],
    exports: [AliOssService],
})
export class AliOssModule {}
