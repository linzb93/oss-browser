import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppMetaModule } from '../app-meta/app-meta.module';
import { AliOssModule } from '../oss/clients/ali-oss/ali-oss.module';
import { AccountController } from './account.controller';
import { Account } from './account.entity';
import { AccountEventsService } from './account.events';
import { AccountRepository } from './account.repository';
import { AccountService } from './account.service';

/**
 * 账号模块。
 *
 * 依赖 `AppMetaModule`（默认账号 ID 存在 app_meta 表）和 `AliOssModule`
 * （保存账号前用临时凭据校验密钥）。`AccountService` 与 `AccountEventsService`
 * 对外导出，供 OSS 模块注入使用。
 */
@Module({
    imports: [TypeOrmModule.forFeature([Account]), AppMetaModule, AliOssModule],
    controllers: [AccountController],
    providers: [AccountRepository, AccountService, AccountEventsService],
    exports: [AccountService, AccountEventsService],
})
export class AccountModule {}
