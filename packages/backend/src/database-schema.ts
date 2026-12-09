import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { type DataSource } from 'typeorm';
import { dbPath } from './shared/constants/path';

/**
 * 基础表结构：应用启动时保证这些表存在（新装机器 / 删库后重建用）。
 *
 * 背景：
 * - `synchronize: false`，TypeORM 不会自动建表；
 * - 打包安装到新电脑后不会执行 git 钩子，所以建表必须由应用自己完成；
 * - 所有语句都是 `IF NOT EXISTS`，对已有数据库是空操作，重复执行安全。
 *
 * 与迁移脚本的关系：
 * - 这里只负责「首次建出完整的基础结构」，后续的加列 / 改数据仍然走
 *   `scripts/db-migrations/` 下的 python 脚本（见 .agents/skills/db-migration-python）；
 * - `scripts/db-migrations/20261201-180000-init-schema.py` 是首次建表时的结构快照，
 *   它之后的结构变更由新脚本承担（例如
 *   `20261202-094101-unify-id-auto-increment.py` 把 collect / history / setting / template
 *   的 id 统一改成自增主键），已有数据库由那些脚本升级，本文件不需要回头改它们。
 */
export const BASE_SCHEMA_STATEMENTS: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS "account" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "platform" integer,
        "name" text,
        "domain" text NOT NULL DEFAULT '',
        "region" text NOT NULL DEFAULT '',
        "access_key_id" text NOT NULL DEFAULT '',
        "access_key_secret" text NOT NULL DEFAULT '',
        "bucket" text NOT NULL DEFAULT ''
    )`,

    `CREATE TABLE IF NOT EXISTS "app_meta" (
        "key" text PRIMARY KEY NOT NULL,
        "value" text NOT NULL DEFAULT ''
    )`,

    `CREATE TABLE IF NOT EXISTS "setting" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "account_id" integer NOT NULL,
        "pixel" integer NOT NULL DEFAULT 1,
        "preview_type" integer NOT NULL DEFAULT 1,
        "home_path" text NOT NULL DEFAULT '',
        "copy_template_id" integer NOT NULL DEFAULT 0,
        "copy_workflow_id" integer NOT NULL DEFAULT 0,
        "delete_source_file" integer NOT NULL DEFAULT 0,
        "ask_delete_source_file" integer NOT NULL DEFAULT 1,
        CONSTRAINT "uq_setting_account" UNIQUE ("account_id"),
        CONSTRAINT "fk_setting_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )`,

    `CREATE TABLE IF NOT EXISTS "collect" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "account_id" integer NOT NULL,
        "name" text NOT NULL DEFAULT '',
        "path" text NOT NULL DEFAULT '',
        "position" integer NOT NULL DEFAULT 0,
        CONSTRAINT "fk_collect_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )`,

    `CREATE TABLE IF NOT EXISTS "template" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "account_id" integer NOT NULL,
        "name" text NOT NULL DEFAULT '',
        "content" text NOT NULL DEFAULT '',
        "position" integer NOT NULL DEFAULT 0,
        CONSTRAINT "fk_template_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )`,

    `CREATE TABLE IF NOT EXISTS "history" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "account_id" integer NOT NULL,
        "path" text NOT NULL DEFAULT '',
        "create_time" text NOT NULL DEFAULT '',
        CONSTRAINT "fk_history_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )`,

    'CREATE INDEX IF NOT EXISTS "idx_collect_account_position" ON "collect" ("account_id", "position")',
    'CREATE INDEX IF NOT EXISTS "idx_template_account_position" ON "template" ("account_id", "position")',
    'CREATE INDEX IF NOT EXISTS "idx_history_account_id" ON "history" ("account_id", "id")',
    'CREATE INDEX IF NOT EXISTS "idx_history_account_path" ON "history" ("account_id", "path")',
];

/**
 * 逐条执行基础建表语句。
 *
 * 全部是 `IF NOT EXISTS`，已有数据库上等价于空操作。
 * @param {DataSource} dataSource - 已初始化的 TypeORM 数据源
 * @returns {Promise<void>}
 */
export async function ensureBaseSchema(dataSource: DataSource): Promise<void> {
    for (const sql of BASE_SCHEMA_STATEMENTS) {
        await dataSource.query(sql);
    }
}

/**
 * 数据库结构引导。
 *
 * 在 `onModuleInit` 阶段执行 `ensureBaseSchema`，保证各模块的
 * `onApplicationBootstrap`（历史记录清理、OSS 适配器初始化等）读表前，
 * 基础表已经存在。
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
