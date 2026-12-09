import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppMetaModule } from '../app-meta/app-meta.module';
import { OssEventsModule } from '../oss/modules/events/oss-events.module';
import { HistoryController } from './history.controller';
import { History } from './history.entity';
import { HistoryRepository } from './history.repository';
import { HistoryService } from './history.service';

/**
 * 上传历史模块。
 *
 * 只依赖 `OssEventsModule` 的事件，不依赖 OSS 模块本身。
 */
@Module({
    imports: [TypeOrmModule.forFeature([History]), AppMetaModule, OssEventsModule],
    controllers: [HistoryController],
    providers: [HistoryRepository, HistoryService],
})
export class HistoryModule {}
