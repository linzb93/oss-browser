#!/usr/bin/env python3
"""SQLite 迁移执行器（配合 .agents/skills/db-migration-python 使用）。

用法：
    python scripts/db-migrate.py               执行尚未执行的迁移脚本
    python scripts/db-migrate.py list          查看脚本与执行状态
    python scripts/db-migrate.py --dry-run     只列出将要执行哪些，不写库
    python scripts/db-migrate.py --db <path>   指定数据库文件（默认自动定位）
    python scripts/db-migrate.py --force       忽略已执行记录，把全部脚本重跑一遍
    python scripts/db-migrate.py --baseline    把当前脚本全部标记为已执行（不执行）

执行过的脚本名记录在数据库内的 `_schema_migrations` 表里，因此：
- 脚本执行后**不要删除**，一直留在 Git 里；
- 每台机器只在第一次遇到某个脚本时执行它，`git pull` 后钩子只补跑新增的那些；
- 换机器 / 删掉数据库文件后，所有脚本会按文件名顺序从头执行一遍，重建出同样的结构。
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import sqlite3
import sys
import traceback
from pathlib import Path
from runpy import run_path

# 仓库根目录（本文件在 scripts/ 下）
ROOT = Path(__file__).resolve().parent.parent
# 迁移脚本目录
MIGRATIONS_DIR = ROOT / 'scripts' / 'db-migrations'
# 记录已执行脚本的表
META_TABLE = '_schema_migrations'
# 迁移脚本从该环境变量读取数据库路径，由本执行器注入
DB_ENV = 'OSS_BROWSER_DB'
# 脚本命名：YYYYMMDD-HHmmss-说明.py，说明部分只允许小写字母、数字和连字符
NAME_RE = re.compile(r'^\d{8}-\d{6}-[a-z0-9]+(?:-[a-z0-9]+)*\.py$')
# 应用目录名：开发态取 package.json#name，打包态取 electron-builder 的 productName
APP_DIR_NAMES = ('oss-browser', 'Ali OSS Browser')


def force_utf8_output() -> None:
    """统一用 UTF-8 输出，避免中文在 Windows 不同终端/编码下变成乱码。"""
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError):
            pass


def user_data_roots() -> list[Path]:
    """返回各平台默认的 userData 根目录候选（按优先级排列）。"""
    home = Path.home()
    if sys.platform == 'win32':
        app_data = Path(os.environ.get('APPDATA') or home / 'AppData' / 'Roaming')
        return [app_data / name for name in APP_DIR_NAMES]
    if sys.platform == 'darwin':
        return [home / 'Library' / 'Application Support' / name for name in APP_DIR_NAMES]
    config_home = Path(os.environ.get('XDG_CONFIG_HOME') or home / '.config')
    return [config_home / name for name in APP_DIR_NAMES]


def default_db_candidates() -> list[Path]:
    """数据库文件的默认候选路径：<userData>/UserData/data.sqlite。"""
    return [root / 'UserData' / 'data.sqlite' for root in user_data_roots()]


def resolve_db_path(explicit: str) -> dict:
    """定位数据库文件。

    优先级：--db 参数 > 环境变量 OSS_BROWSER_DB > 默认候选里最近修改过的那个。
    一个都不存在时返回第一个候选并标记 missing，由调用方决定是否新建。
    """
    candidates = default_db_candidates()
    if explicit:
        path = Path(explicit).expanduser().resolve()
        return {'path': path, 'source': '--db', 'candidates': candidates, 'missing': not path.exists()}

    from_env = os.environ.get(DB_ENV)
    if from_env:
        path = Path(from_env).expanduser()
        return {'path': path, 'source': DB_ENV, 'candidates': candidates, 'missing': not path.exists()}

    existing = [candidate for candidate in candidates if candidate.exists()]
    if existing:
        # 开发态和安装态可能各有一份，取最近写入的
        existing.sort(key=lambda item: item.stat().st_mtime, reverse=True)
        return {'path': existing[0], 'source': 'auto', 'candidates': candidates, 'missing': False}

    return {'path': candidates[0], 'source': 'auto', 'candidates': candidates, 'missing': True}


def sha256_of(path: Path) -> str:
    """计算文件内容摘要，用于发现「已执行的脚本事后被改过」。"""
    return hashlib.sha256(path.read_bytes()).hexdigest()


def collect_migrations() -> list[dict]:
    """收集目录下的迁移脚本，按文件名升序（时间戳前缀决定执行顺序）。"""
    if not MIGRATIONS_DIR.is_dir():
        return []
    migrations = []
    for path in sorted(MIGRATIONS_DIR.iterdir(), key=lambda item: item.name):
        if path.is_file() and NAME_RE.match(path.name):
            migrations.append({'name': path.name, 'path': path, 'checksum': sha256_of(path)})
    return migrations


def open_db(path: Path) -> sqlite3.Connection:
    """打开数据库连接（调用方保证父目录存在）。"""
    conn = sqlite3.connect(str(path), isolation_level=None)
    conn.execute('PRAGMA foreign_keys = ON')
    conn.execute('PRAGMA busy_timeout = 5000')
    try:
        conn.execute('PRAGMA journal_mode = WAL')
    except sqlite3.DatabaseError:
        # 网络盘 / 只读介质上可能设置失败，不影响迁移本身
        pass
    return conn


def ensure_meta_table(conn: sqlite3.Connection) -> None:
    """确保记录表存在。"""
    conn.execute(
        f'CREATE TABLE IF NOT EXISTS "{META_TABLE}" ('
        ' "name" text PRIMARY KEY NOT NULL,'
        " \"applied_at\" text NOT NULL DEFAULT '',"
        " \"checksum\" text NOT NULL DEFAULT ''"
        ')'
    )


def read_applied(conn: sqlite3.Connection) -> dict[str, dict]:
    """读取已执行记录：脚本名 -> {applied_at, checksum}。"""
    ensure_meta_table(conn)
    rows = conn.execute(f'SELECT name, applied_at, checksum FROM "{META_TABLE}"').fetchall()
    return {row[0]: {'applied_at': row[1], 'checksum': row[2]} for row in rows}


def mark_applied(conn: sqlite3.Connection, migration: dict) -> None:
    """记录脚本已执行。"""
    conn.execute(
        f'INSERT OR REPLACE INTO "{META_TABLE}" (name, applied_at, checksum) VALUES (?, ?, ?)',
        (migration['name'], _now(), migration['checksum']),
    )


def _now() -> str:
    """当前时间的 ISO 字符串（本地时区）。"""
    from datetime import datetime

    return datetime.now().astimezone().isoformat(timespec='seconds')


def print_target(target: dict) -> None:
    """打印当前定位到的数据库。"""
    suffix = '（文件不存在）' if target['missing'] else ''
    print(f"数据库：{target['path']}{suffix}  [来源：{target['source']}]")
    if target['source'] == 'auto':
        others = [str(item) for item in target['candidates'] if item != target['path']]
        if others:
            print(f'  其他候选：{" | ".join(others)}')


def print_list(migrations: list[dict], applied: dict[str, dict]) -> None:
    """打印脚本清单。"""
    if not migrations:
        print('迁移目录里还没有脚本。')
        return
    for migration in migrations:
        record = applied.get(migration['name'])
        if record is None:
            print(f"  [待执行] {migration['name']}")
            continue
        changed = ''
        if record['checksum'] and record['checksum'] != migration['checksum']:
            changed = '  <- 内容已变更（已执行的脚本不要再改）'
        print(f"  [已执行] {migration['name']}  {record['applied_at']}{changed}")


def run_migration(migration: dict) -> None:
    """在独立模块命名空间里执行一个脚本（脚本自身负责连接与事务）。"""
    run_path(str(migration['path']), run_name='__main__')


def main(argv: list[str]) -> int:
    """主流程，返回进程退出码。"""
    force_utf8_output()
    parser = argparse.ArgumentParser(
        prog='db-migrate',
        description='执行 scripts/db-migrations 下的 SQLite 迁移脚本。',
        add_help=True,
    )
    parser.add_argument(
        'command',
        nargs='?',
        default='run',
        choices=['run', 'list'],
        help='run（默认）执行待执行脚本；list 查看状态',
    )
    parser.add_argument('--db', dest='db', default='', help='数据库文件路径（默认自动定位）')
    parser.add_argument('-n', '--dry-run', dest='dry_run', action='store_true', help='只列出将要执行的脚本')
    parser.add_argument('--force', action='store_true', help='忽略已执行记录，把全部脚本重跑一遍（谨慎）')
    parser.add_argument('--baseline', action='store_true', help='把当前脚本全部标记为已执行，但不实际执行')
    args = parser.parse_args(argv)

    migrations = collect_migrations()
    target = resolve_db_path(args.db)

    if args.command == 'list':
        print_target(target)
        print(f'迁移目录：{MIGRATIONS_DIR}')
        if target['missing']:
            print('（数据库不存在：所有脚本都视为待执行）')
            print_list(migrations, {})
            return 0
        conn = open_db(target['path'])
        try:
            print_list(migrations, read_applied(conn))
        finally:
            conn.close()
        return 0

    if not migrations:
        print('迁移目录里还没有脚本，跳过。')
        return 0

    if target['missing']:
        if args.dry_run:
            print_target(target)
            print('（数据库不存在：所有脚本都视为待执行）')
            print_list(migrations, {})
            return 0
        print(f"[warn] 数据库不存在，将新建：{target['path']}")
        target['path'].parent.mkdir(parents=True, exist_ok=True)
        target['missing'] = False

    conn = open_db(target['path'])
    try:
        applied = {} if args.force else read_applied(conn)
        pending = [item for item in migrations if item['name'] not in applied]

        print_target(target)
        print(f'迁移目录：{MIGRATIONS_DIR}')
        print_list(migrations, applied)

        if args.baseline:
            for migration in pending:
                mark_applied(conn, migration)
                print(f"[mark] {migration['name']}")
            print(f'[ok] 已把 {len(pending)} 个脚本标记为已执行（未实际执行）')
            return 0

        if not pending:
            print('[ok] 没有待执行的迁移')
            return 0

        if args.dry_run:
            print(f'[dry-run] 待执行 {len(pending)} 个脚本，未写入数据库')
            return 0

        # 脚本通过环境变量拿到数据库路径，避免在脚本里写死绝对路径
        os.environ[DB_ENV] = str(target['path'])

        for migration in pending:
            print(f"[run ] {migration['name']}")
            try:
                run_migration(migration)
            except SystemExit as error:  # 脚本里 sys.exit(非 0) 也视为失败
                code = error.code if isinstance(error.code, int) else 1
                if code != 0:
                    print(f"[fail] {migration['name']} 以退出码 {code} 结束")
                    print('[fail] 已中止，该脚本未记录为已执行；修好后重跑：python scripts/db-migrate.py')
                    return 1
            except BaseException:  # noqa: BLE001 - 迁移失败必须停下并保留脚本
                print(f"[fail] {migration['name']}")
                traceback.print_exc()
                print('[fail] 已中止，该脚本未记录为已执行；修好后重跑：python scripts/db-migrate.py')
                return 1
            mark_applied(conn, migration)
            print(f"[ok  ] {migration['name']}")

        print(f'[ok] 已执行 {len(pending)} 个迁移脚本')
        return 0
    finally:
        conn.close()


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
