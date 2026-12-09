import { mkdirSync } from 'node:fs';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { dbPath, root } from '@/shared/constants/path';
import { AppMetaRepository } from './app-meta.repository';
import { DatabaseSchemaService } from './database-schema.service';
import { Account, AppMeta, CollectItem, History, Setting, Template } from './entities';

/**
 * 数据库模块。
 *
 * 用 `TypeOrmModule.forRootAsync` 建立全局 SQLite 连接（驱动 better-sqlite3），
 * 各业务模块再用 `TypeOrmModule.forFeature` 注册自己的实体仓库。
 *
 * 注意 `synchronize: false`：表结构由 `DatabaseSchemaService` 兜底建出，
 * 后续的结构变更走 `scripts/db-migrations/` 下的 python 脚本，
 * 不能让 TypeORM 在启动时自动改表。
 */
@Module({
    imports: [
        TypeOrmModule.forRootAsync({
            useFactory: () => {
                // 数据库文件所在目录可能还不存在（新装机器），连接前先建好
                mkdirSync(root, { recursive: true });
                return {
                    type: 'better-sqlite3' as const,
                    database: dbPath,
                    entities: [Account, Setting, CollectItem, Template, History, AppMeta],
                    synchronize: false,
                    // WAL 由 TypeORM 在建立连接时设置；外键由 better-sqlite3 driver 自动开启
                    enableWAL: true,
                    logging: false,
                };
            },
        }),
        TypeOrmModule.forFeature([AppMeta]),
    ],
    providers: [DatabaseSchemaService, AppMetaRepository],
    exports: [AppMetaRepository],
})
export class DatabaseModule {}
