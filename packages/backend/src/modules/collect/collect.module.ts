import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppMetaModule } from '../app-meta/app-meta.module';
import { CollectController } from './collect.controller';
import { CollectItem } from './collect.entity';
import { CollectRepository } from './collect.repository';
import { CollectService } from './collect.service';

/**
 * 收藏模块。
 */
@Module({
    imports: [TypeOrmModule.forFeature([CollectItem]), AppMetaModule],
    controllers: [CollectController],
    providers: [CollectRepository, CollectService],
})
export class CollectModule {}
