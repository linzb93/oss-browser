import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppMetaModule } from '../app-meta/app-meta.module';
import { SettingController } from './setting.controller';
import { Setting } from './setting.entity';
import { SettingRepository } from './setting.repository';
import { SettingService } from './setting.service';

/**
 * 设置模块。
 *
 * `SettingService` 对外导出：模板模块复制样式时需要读取当前设置。
 */
@Module({
    imports: [TypeOrmModule.forFeature([Setting]), AppMetaModule],
    controllers: [SettingController],
    providers: [SettingRepository, SettingService],
    exports: [SettingService],
})
export class SettingModule {}
