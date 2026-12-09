import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '@/infra/database/database.module';
import { Template } from '@/infra/database/entities';
import { SettingModule } from '../setting/setting.module';
import { UtilModule } from '../util/util.module';
import { TemplateController } from './template.controller';
import { TemplateRepository } from './template.repository';
import { TemplateService } from './template.service';

/**
 * 模板模块。
 *
 * 依赖设置模块（读取「复制样式」选中的模板 ID）与工具模块（写剪贴板）。
 */
@Module({
    imports: [TypeOrmModule.forFeature([Template]), DatabaseModule, SettingModule, UtilModule],
    controllers: [TemplateController],
    providers: [TemplateRepository, TemplateService],
})
export class TemplateModule {}
