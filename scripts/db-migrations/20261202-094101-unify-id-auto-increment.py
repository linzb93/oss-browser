"""把 collect / history / setting / template 的 id 统一改成数据库自增主键。

改造前：
- `collect`：`id` 是 text，主键是 `(account_id, id)`，既不是全局唯一也不自增；
- `template`：`id` 是整数，但只是账号内编号，主键是 `(account_id, id)`，同样不唯一、不自增；
- `history`：`seq` 才是自增主键，`id` 是 uuid，`id` 不唯一也不自增；
- `setting`：主键是 `account_id`，压根没有 `id` 字段。

改造后四张表结构一致：
- `id` 为 `integer PRIMARY KEY AUTOINCREMENT`，全局唯一、从 1 开始自增；
- `account_id` 变成普通外键列（`setting` 上唯一），并补上 `(account_id, ...)` 索引。

数据搬迁：
- 按原来的展示顺序重新分配 id（`history` 按原 `seq` 升序，`collect`/`template` 按
  `(account_id, position, id)` 升序），保证列表顺序不变；
- `template` 的 id 变成全局自增后会与其它账号的旧 id 冲突，因此同步把
  `setting.copy_template_id` 重映射到新 id；指向已删除模板的置 0。

幂等：逐表检查是否已经是「单列整数 id 且带 AUTOINCREMENT」，已满足就跳过；
DDL 全部在同一个事务里，失败整体回滚。
"""

import os
import sqlite3
import sys

DB_ENV = 'OSS_BROWSER_DB'

# 四张表的建表语句（`{table}` 会被替换成实际表名）
DDL = {
    'collect': """CREATE TABLE "{table}" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "account_id" integer NOT NULL,
        "name" text NOT NULL DEFAULT '',
        "path" text NOT NULL DEFAULT '',
        "position" integer NOT NULL DEFAULT 0,
        CONSTRAINT "fk_collect_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )""",
    'template': """CREATE TABLE "{table}" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "account_id" integer NOT NULL,
        "name" text NOT NULL DEFAULT '',
        "content" text NOT NULL DEFAULT '',
        "position" integer NOT NULL DEFAULT 0,
        CONSTRAINT "fk_template_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )""",
    'setting': """CREATE TABLE "{table}" (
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
    )""",
    'history': """CREATE TABLE "{table}" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "account_id" integer NOT NULL,
        "path" text NOT NULL DEFAULT '',
        "create_time" text NOT NULL DEFAULT '',
        CONSTRAINT "fk_history_account" FOREIGN KEY ("account_id")
            REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )""",
}

# 重建表后需要补回的索引
INDEXES = {
    'collect': [
        'CREATE INDEX IF NOT EXISTS "idx_collect_account_position" ON "{table}" ("account_id", "position")',
    ],
    'template': [
        'CREATE INDEX IF NOT EXISTS "idx_template_account_position" ON "{table}" ("account_id", "position")',
    ],
    'setting': [],
    'history': [
        'CREATE INDEX IF NOT EXISTS "idx_history_account_id" ON "{table}" ("account_id", "id")',
        'CREATE INDEX IF NOT EXISTS "idx_history_account_path" ON "{table}" ("account_id", "path")',
    ],
}

# 处理顺序：template 先重建，setting 需要它的「旧 id -> 新 id」映射
ORDER = ('template', 'setting', 'collect', 'history')

# 旧版 history 的索引名（重建后不再使用）
OBSOLETE_INDEXES = ('idx_history_account_seq',)


def table_sql(conn: sqlite3.Connection, table: str) -> str | None:
    """读取表的建表 SQL；表不存在时返回 None。"""
    row = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", (table,)
    ).fetchone()
    return row[0] if row else None


def is_auto_increment_id(conn: sqlite3.Connection, table: str) -> bool:
    """判断表是否已经是「单列整数 id + AUTOINCREMENT」。"""
    # PRAGMA table_info 的列：cid, name, type, notnull, dflt_value, pk
    info = conn.execute(f'PRAGMA table_info("{table}")').fetchall()
    pk_columns = [row for row in info if row[5]]
    if len(pk_columns) != 1:
        return False
    _, name, column_type, _, _, _ = pk_columns[0]
    if name != 'id' or (column_type or '').lower() != 'integer':
        return False
    return 'AUTOINCREMENT' in (table_sql(conn, table) or '').upper()


def copy_collect(conn: sqlite3.Connection, target: str) -> None:
    """按原展示顺序搬迁收藏记录，id 由新表自增分配。"""
    rows = conn.execute(
        'SELECT account_id, name, path, position FROM "collect"'
        ' ORDER BY account_id, position, id'
    ).fetchall()
    conn.executemany(
        f'INSERT INTO "{target}" (account_id, name, path, position) VALUES (?, ?, ?, ?)',
        rows,
    )
    print(f'  - collect: 搬迁 {len(rows)} 行')


def copy_template(conn: sqlite3.Connection, target: str) -> dict[tuple[int, int], int]:
    """搬迁模板并按插入顺序记录「(account_id, 旧 id) -> 新 id」映射。"""
    rows = conn.execute(
        'SELECT account_id, id, name, content, position FROM "template"'
        ' ORDER BY account_id, position, id'
    ).fetchall()
    mapping: dict[tuple[int, int], int] = {}
    for account_id, old_id, name, content, position in rows:
        cursor = conn.execute(
            f'INSERT INTO "{target}" (account_id, name, content, position) VALUES (?, ?, ?, ?)',
            (account_id, name, content, position),
        )
        mapping[(int(account_id), int(old_id))] = int(cursor.lastrowid)
    print(f'  - template: 搬迁 {len(rows)} 行（id 已重新分配）')
    return mapping


def copy_setting(
    conn: sqlite3.Connection, target: str, template_map: dict[tuple[int, int], int] | None
) -> None:
    """搬迁设置行；模板 id 变化时同步重映射 copy_template_id。"""
    rows = conn.execute(
        'SELECT account_id, pixel, preview_type, home_path, copy_template_id,'
        ' copy_workflow_id, delete_source_file, ask_delete_source_file'
        ' FROM "setting" ORDER BY account_id'
    ).fetchall()
    remapped = 0
    reset = 0
    for row in rows:
        account_id, pixel, preview_type, home_path, copy_template_id, copy_workflow_id, \
            delete_source_file, ask_delete_source_file = row
        if template_map is None:
            new_copy_template_id = int(copy_template_id or 0)
        else:
            old_copy_template_id = int(copy_template_id or 0)
            new_copy_template_id = template_map.get((int(account_id), old_copy_template_id), 0)
            if new_copy_template_id != old_copy_template_id:
                if new_copy_template_id:
                    remapped += 1
                else:
                    reset += 1
        conn.execute(
            f'INSERT INTO "{target}" (account_id, pixel, preview_type, home_path,'
            ' copy_template_id, copy_workflow_id, delete_source_file, ask_delete_source_file)'
            ' VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            (
                account_id,
                pixel,
                preview_type,
                home_path,
                new_copy_template_id,
                copy_workflow_id,
                delete_source_file,
                ask_delete_source_file,
            ),
        )
    detail = ''
    if template_map is not None:
        detail = f'（copy_template_id 重映射 {remapped} 个，失效置 0 的 {reset} 个）'
    print(f'  - setting: 搬迁 {len(rows)} 行{detail}')


def copy_history(conn: sqlite3.Connection, target: str) -> None:
    """按原 seq 顺序搬迁历史记录，保证倒序分页的顺序不变。"""
    rows = conn.execute(
        'SELECT account_id, path, create_time FROM "history" ORDER BY seq'
    ).fetchall()
    conn.executemany(
        f'INSERT INTO "{target}" (account_id, path, create_time) VALUES (?, ?, ?)',
        rows,
    )
    print(f'  - history: 搬迁 {len(rows)} 行（seq 与 uuid 由自增 id 取代）')


def rebuild_table(
    conn: sqlite3.Connection, table: str, template_map: dict[tuple[int, int], int] | None
) -> dict[tuple[int, int], int] | None:
    """用「建新表 -> 搬数据 -> 删旧表 -> 改名 -> 补索引」的方式重建一张表。"""
    target = f'{table}__new'
    conn.execute(f'DROP TABLE IF EXISTS "{target}"')
    conn.execute(DDL[table].format(table=target))

    if table == 'template':
        template_map = copy_template(conn, target)
    elif table == 'setting':
        copy_setting(conn, target, template_map)
    elif table == 'collect':
        copy_collect(conn, target)
    else:
        copy_history(conn, target)

    conn.execute(f'DROP TABLE "{table}"')
    conn.execute(f'ALTER TABLE "{target}" RENAME TO "{table}"')
    # 极少数 SQLite 版本重命名时不会同步 sqlite_sequence，留一条脏记录不影响自增，直接清掉
    try:
        conn.execute('DELETE FROM sqlite_sequence WHERE name = ?', (target,))
    except sqlite3.OperationalError:
        # 库里还没有任何 AUTOINCREMENT 表时 sqlite_sequence 不存在，忽略
        pass
    for sql in INDEXES[table]:
        conn.execute(sql.format(table=table))
    return template_map


def main() -> int:
    """执行迁移，返回退出码。"""
    db_path = os.environ.get(DB_ENV)
    if not db_path:
        print(
            f'[fail] 没有设置环境变量 {DB_ENV}，请通过 python scripts/db-migrate.py 执行本脚本',
            file=sys.stderr,
        )
        return 1

    conn = sqlite3.connect(db_path, isolation_level=None)
    try:
        # 重建表期间必须先关闭外键，否则 DROP / RENAME 会被外键约束挡住
        conn.execute('PRAGMA foreign_keys = OFF')
        conn.execute('BEGIN')
        try:
            existing = [table for table in ORDER if table_sql(conn, table) is not None]
            missing = [table for table in ORDER if table not in existing]
            if missing:
                print(f'[skip] 这些表还不存在，交给应用启动时的建表逻辑处理：{", ".join(missing)}')

            pending = [table for table in existing if not is_auto_increment_id(conn, table)]
            already = [table for table in existing if table not in pending]

            if already:
                print(f'[skip] 已经是自增 id，无需改动：{", ".join(already)}')
            if not pending:
                conn.execute('COMMIT')
                print('[ok] 四张表都已经是自增 id，本次没有改动')
                return 0

            print(f'[run ] 需要重建：{", ".join(pending)}')
            template_map: dict[tuple[int, int], int] | None = None
            for table in ORDER:
                if table not in pending:
                    continue
                template_map = rebuild_table(conn, table, template_map)

            # 旧版 history 依赖 seq 的索引在重建后已不存在，这里兜底清理残留
            for index_name in OBSOLETE_INDEXES:
                conn.execute(f'DROP INDEX IF EXISTS "{index_name}"')

            violations = conn.execute('PRAGMA foreign_key_check').fetchall()
            if violations:
                raise RuntimeError(f'外键校验失败，存在 {len(violations)} 条悬空引用：{violations[:5]}')

            conn.execute('COMMIT')
        except BaseException:
            conn.execute('ROLLBACK')
            raise

        conn.execute('PRAGMA foreign_keys = ON')
    finally:
        conn.close()

    print('[ok] collect / history / setting / template 的 id 已改为自增主键')
    return 0


if __name__ == '__main__':
    sys.exit(main())
