import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module';
import { AccountService } from '../account/account.service';
import { UtilModule } from '../util/util.module';
import { UtilService } from '../util/util.service';
import AliOssAdapter from './adapter/Ali/Impl';
import { AliOssModule } from './clients/ali-oss/ali-oss.module';
import { OssEventsModule } from './modules/events/oss-events.module';
import { OSS_ADAPTER } from './oss.constants';
import { OssController } from './oss.controller';
import { OssService } from './oss.service';

/**
 * OSS 模块。
 *
 * 当前只有一个适配器实现（阿里云 OSS）。适配器是 `new` 出来的普通对象而不是
 * provider，因此用工厂显式注入它需要的账号服务与工具服务，
 * `OssService` 只负责持有适配器实例、维护剪贴板与当前目录状态、转发事件。
 */
@Module({
    imports: [AccountModule, UtilModule, AliOssModule, OssEventsModule],
    controllers: [OssController],
    providers: [
        OssService,
        {
            provide: OSS_ADAPTER,
            useFactory: (accountService: AccountService, utilService: UtilService) =>
                new AliOssAdapter(
                    { sizeBoundary: '20MB' },
                    { accountService, utilService },
                ),
            inject: [AccountService, UtilService],
        },
    ],
    // 菜单模块的右键「粘贴」需要调用 OssService
    exports: [OssService],
})
export class OssModule {}
