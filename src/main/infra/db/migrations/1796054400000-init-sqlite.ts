import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * 初始化 SQLite 表结构。
 *
 * 这里的 DDL 与 `scripts/migrate-json-to-sqlite.py` 中的建表语句必须保持一致：
 * Python 脚本会先建好表并写入数据，应用首次启动时本迁移使用 `IF NOT EXISTS`
 * 只补建缺失的表/索引，然后由 TypeORM 记录迁移版本。
 */
export class InitSqlite1796054400000 implements MigrationInterface {
    name = 'InitSqlite1796054400000';

    /**
     * 创建全部业务表与索引。
     * @param {QueryRunner} queryRunner - TypeORM 查询执行器
     * @returns {Promise<void>}
     */
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "app_meta" (
                "key" text PRIMARY KEY NOT NULL,
                "value" text NOT NULL DEFAULT ''
            )
        `);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "account" (
                "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
                "platform" integer,
                "name" text,
                "domain" text NOT NULL DEFAULT '',
                "region" text NOT NULL DEFAULT '',
                "access_key_id" text NOT NULL DEFAULT '',
                "access_key_secret" text NOT NULL DEFAULT '',
                "bucket" text NOT NULL DEFAULT ''
            )
        `);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "setting" (
                "account_id" integer PRIMARY KEY NOT NULL,
                "pixel" integer NOT NULL DEFAULT 1,
                "preview_type" integer NOT NULL DEFAULT 1,
                "home_path" text NOT NULL DEFAULT '',
                "copy_template_id" integer NOT NULL DEFAULT 0,
                "copy_workflow_id" integer NOT NULL DEFAULT 0,
                "delete_source_file" integer NOT NULL DEFAULT 0,
                "ask_delete_source_file" integer NOT NULL DEFAULT 1,
                CONSTRAINT "fk_setting_account" FOREIGN KEY ("account_id")
                    REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "collect" (
                "account_id" integer NOT NULL,
                "id" text NOT NULL,
                "name" text NOT NULL DEFAULT '',
                "path" text NOT NULL DEFAULT '',
                "position" integer NOT NULL DEFAULT 0,
                PRIMARY KEY ("account_id", "id"),
                CONSTRAINT "fk_collect_account" FOREIGN KEY ("account_id")
                    REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "template" (
                "account_id" integer NOT NULL,
                "id" integer NOT NULL,
                "name" text NOT NULL DEFAULT '',
                "content" text NOT NULL DEFAULT '',
                "position" integer NOT NULL DEFAULT 0,
                PRIMARY KEY ("account_id", "id"),
                CONSTRAINT "fk_template_account" FOREIGN KEY ("account_id")
                    REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "history" (
                "seq" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
                "account_id" integer NOT NULL,
                "id" text NOT NULL,
                "path" text NOT NULL DEFAULT '',
                "create_time" text NOT NULL DEFAULT '',
                CONSTRAINT "uq_history_account_id" UNIQUE ("account_id", "id"),
                CONSTRAINT "fk_history_account" FOREIGN KEY ("account_id")
                    REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);

        await queryRunner.query(
            'CREATE INDEX IF NOT EXISTS "idx_collect_account_position" ON "collect" ("account_id", "position")',
        );
        await queryRunner.query(
            'CREATE INDEX IF NOT EXISTS "idx_template_account_position" ON "template" ("account_id", "position")',
        );
        await queryRunner.query(
            'CREATE INDEX IF NOT EXISTS "idx_history_account_seq" ON "history" ("account_id", "seq")',
        );
        await queryRunner.query(
            'CREATE INDEX IF NOT EXISTS "idx_history_account_path" ON "history" ("account_id", "path")',
        );
    }

    /**
     * 回滚：删除全部业务表与索引。
     * @param {QueryRunner} queryRunner - TypeORM 查询执行器
     * @returns {Promise<void>}
     */
    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_history_account_path"');
        await queryRunner.query('DROP INDEX IF EXISTS "idx_history_account_seq"');
        await queryRunner.query('DROP INDEX IF EXISTS "idx_template_account_position"');
        await queryRunner.query('DROP INDEX IF EXISTS "idx_collect_account_position"');
        await queryRunner.query('DROP TABLE IF EXISTS "history"');
        await queryRunner.query('DROP TABLE IF EXISTS "template"');
        await queryRunner.query('DROP TABLE IF EXISTS "collect"');
        await queryRunner.query('DROP TABLE IF EXISTS "setting"');
        await queryRunner.query('DROP TABLE IF EXISTS "account"');
        await queryRunner.query('DROP TABLE IF EXISTS "app_meta"');
    }
}
