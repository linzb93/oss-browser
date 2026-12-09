"""迁移脚本模板：复制成 scripts/db-migrations/YYYYMMDD-HHmmss-<说明>.py 后再修改。

规则（详见 .agents/skills/db-migration-python/SKILL.md）：
1. 一个脚本只做一件事，文件名的时间戳决定执行顺序；
2. 用事务包裹，出错回滚后抛出，执行器不会把它记为已执行；
3. 尽量写成可重跑：CREATE TABLE IF NOT EXISTS / INSERT OR IGNORE / 先判断再改；
4. 已经执行过的脚本不要再改，要修正就新加一个脚本；
5. 表结构变了，记得同步 packages/backend/src/modules/*/*.entity.ts 与 packages/backend/src/types/api.d.ts。

本地执行：python scripts/db-migrate.py
只预览：  python scripts/db-migrate.py --dry-run
看列表：  python scripts/db-migrate.py list
"""

import os
import sqlite3
import sys

DB_ENV = 'OSS_BROWSER_DB'


def main() -> int:
    """执行迁移，返回退出码。"""
    db_path = os.environ.get(DB_ENV)
    if not db_path:
        print(f'[fail] 没有设置环境变量 {DB_ENV}，请通过 python scripts/db-migrate.py 执行本脚本', file=sys.stderr)
        return 1

    conn = sqlite3.connect(db_path, isolation_level=None)
    try:
        conn.execute('PRAGMA foreign_keys = ON')
        conn.execute('BEGIN')
        try:
            # 示例：建表（改成实际变更）
            conn.execute(
                'CREATE TABLE IF NOT EXISTS "demo" ('
                ' "id" integer PRIMARY KEY NOT NULL,'
                " \"name\" text NOT NULL DEFAULT ''"
                ')'
            )
            conn.execute('COMMIT')
        except BaseException:
            conn.execute('ROLLBACK')
            raise
    finally:
        conn.close()

    print('[ok] 示例迁移已在当前数据库执行')
    return 0


if __name__ == '__main__':
    sys.exit(main())
