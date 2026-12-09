import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppMeta } from './app-meta.entity';
import { AppMetaRepository } from './app-meta.repository';

/**
 * 全局元数据模块（`app_meta` 表）。
 *
 * 提供 `AppMetaRepository`，供需要读取 / 写入 `defaultAppId` 等全局配置的模块注入。
 */
@Module({
    imports: [TypeOrmModule.forFeature([AppMeta])],
    providers: [AppMetaRepository],
    exports: [AppMetaRepository],
})
export class AppMetaModule {}
