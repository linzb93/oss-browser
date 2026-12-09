import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '@/infra/database/database.module';
import { History } from '@/infra/database/entities';
import { OssEventsModule } from '../oss/oss-events.module';
import { HistoryController } from './history.controller';
import { HistoryRepository } from './history.repository';
import { HistoryService } from './history.service';

/**
 * 上传历史模块。
 *
 * 只依赖 `OssEventsModule` 的事件，不依赖 OSS 模块本身。
 */
@Module({
    imports: [TypeOrmModule.forFeature([History]), DatabaseModule, OssEventsModule],
    controllers: [HistoryController],
    providers: [HistoryRepository, HistoryService],
})
export class HistoryModule {}
