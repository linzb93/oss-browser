import { Module } from '@nestjs/common';
import { OssEventsService } from './oss.events';

/**
 * OSS 事件模块。
 *
 * 单独拆出来是为了让历史模块只依赖事件，而不依赖整个 OSS 模块
 * （OSS 模块又依赖账号模块，混在一起会让依赖图变复杂）。
 */
@Module({
    providers: [OssEventsService],
    exports: [OssEventsService],
})
export class OssEventsModule {}
