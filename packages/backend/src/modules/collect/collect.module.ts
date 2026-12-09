import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '@/infra/database/database.module';
import { CollectItem } from '@/infra/database/entities';
import { CollectController } from './collect.controller';
import { CollectRepository } from './collect.repository';
import { CollectService } from './collect.service';

/**
 * 收藏模块。
 */
@Module({
    imports: [TypeOrmModule.forFeature([CollectItem]), DatabaseModule],
    controllers: [CollectController],
    providers: [CollectRepository, CollectService],
})
export class CollectModule {}
