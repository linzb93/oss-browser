"""初始化 SQLite 基础表结构。

对应 src/main/infra/db/schema.ts 的 BASE_SCHEMA_STATEMENTS：
应用启动时也会执行同一组语句，用来兜底「新装机器 / 删库后没有表」的情况；
本脚本用于在没有启动应用的情况下把库建出来，也在这里留一份结构快照。

全部是 IF NOT EXISTS，对已有数据库是空操作，可安全重跑。
"""

import os
import sqlite3
import sys

DB_ENV = 'OSS_BROWSER_DB'

STATEMENTS = [
    """CREATE TABLE IF NOT EXISTS "account" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "platform" integer,
        "name" text,
        "domain" text NOT NULL DEFAULT '',
        "region" text NOT NULL DEFAULT '',
        "access_key_id" text NOT NULL DEFAULT '',
        "access_key_secret" text NOT NULL DEFAULT '',
        "bucket" text NOT NULL DEFAULT ''
    )""",
    """CREATE TABLE IF NOT EXISTS "app_meta" (
        "key" text PRIMARY KEY NOT NULL,
        "value" text NOT NULL DEFAULT ''
    )""",
    """CREATE TABLE IF NOT EXISTS "setting" (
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
    )""",
    """CREATE TABLE IF NOT EXISTS "collect" (
        "account_id" integer NOT NULL,
        "id" text NOT NULL,
        "name" text NOT NULL DEFAULT '',
        "path" text NOT NULL DEFAULT '',
        "position" integer NOT NULL DEFAULT 0,
        PRIMARY KEY ("account_id", "id"),
        CONSTRAINT "fk_collect_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )""",
    """CREATE TABLE IF NOT EXISTS "template" (
        "account_id" integer NOT NULL,
        "id" integer NOT NULL,
        "name" text NOT NULL DEFAULT '',
        "content" text NOT NULL DEFAULT '',
        "position" integer NOT NULL DEFAULT 0,
        PRIMARY KEY ("account_id", "id"),
        CONSTRAINT "fk_template_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )""",
    """CREATE TABLE IF NOT EXISTS "history" (
        "seq" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "account_id" integer NOT NULL,
        "id" text NOT NULL,
        "path" text NOT NULL DEFAULT '',
        "create_time" text NOT NULL DEFAULT '',
        CONSTRAINT "uq_history_account_id" UNIQUE ("account_id", "id"),
        CONSTRAINT "fk_history_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )""",
    'CREATE INDEX IF NOT EXISTS "idx_collect_account_position" ON "collect" ("account_id", "position")',
    'CREATE INDEX IF NOT EXISTS "idx_template_account_position" ON "template" ("account_id", "position")',
    'CREATE INDEX IF NOT EXISTS "idx_history_account_seq" ON "history" ("account_id", "seq")',
    'CREATE INDEX IF NOT EXISTS "idx_history_account_path" ON "history" ("account_id", "path")',
]


def main() -> int:
    """建出基础表结构，返回退出码。"""
    db_path = os.environ.get(DB_ENV)
    if not db_path:
        print(f'[fail] 没有设置环境变量 {DB_ENV}，请通过 python scripts/db-migrate.py 执行本脚本', file=sys.stderr)
        return 1

    conn = sqlite3.connect(db_path, isolation_level=None)
    try:
        conn.execute('PRAGMA foreign_keys = ON')
        conn.execute('BEGIN')
        try:
            for sql in STATEMENTS:
                conn.execute(sql)
            conn.execute('COMMIT')
        except BaseException:
            conn.execute('ROLLBACK')
            raise
    finally:
        conn.close()

    print('[ok] 基础表结构已就绪（account/app_meta/setting/collect/template/history）')
    return 0


if __name__ == '__main__':
    sys.exit(main())
