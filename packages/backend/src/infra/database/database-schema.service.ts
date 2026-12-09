import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { type DataSource } from 'typeorm';
import { dbPath } from '@/shared/constants/path';
import { ensureBaseSchema } from './schema';

/**
 * 数据库结构引导。
 *
 * 在 `onModuleInit` 阶段执行 `ensureBaseSchema`，保证「所有模块初始化完成前」
 * 基础表已经存在 —— 比 `onApplicationBootstrap` 更早，因此历史记录清理、
 * 账号读取这类启动逻辑不会撞上“表不存在”。
 *
 * 连接关闭由 `@nestjs/typeorm` 的 TypeOrmCoreModule 在应用 shutdown 时处理。
 */
@Injectable()
export class DatabaseSchemaService implements OnModuleInit {
    private readonly logger = new Logger(DatabaseSchemaService.name);

    constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

    /**
     * 建出基础表结构（全部是 IF NOT EXISTS，重复执行安全）。
     * @returns {Promise<void>}
     */
    async onModuleInit(): Promise<void> {
        await ensureBaseSchema(this.dataSource);
        this.logger.log(`SQLite 已就绪：${dbPath}`);
    }
}
