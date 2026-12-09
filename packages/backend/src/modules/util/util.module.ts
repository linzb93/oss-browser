import { Module } from '@nestjs/common';
import { UtilController } from './util.controller';
import { UtilService } from './util.service';

/**
 * 工具模块。
 *
 * `UtilService` 对外导出：模板模块复制样式时用它写剪贴板，OSS 模块下载文件时用它落盘。
 * 依赖全局的 `WindowModule` 向渲染层推送下载进度。
 */
@Module({
    controllers: [UtilController],
    providers: [UtilService],
    exports: [UtilService],
})
export class UtilModule {}
