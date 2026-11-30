#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 oss-browser 3.x 的 JSON 用户数据迁移为 4.0 使用的 SQLite 数据库。

用法:
    python3 scripts/migrate-json-to-sqlite.py
    python3 scripts/migrate-json-to-sqlite.py --user-data "/path/to/UserData"
    python3 scripts/migrate-json-to-sqlite.py --user-data "/path/to/UserData" --force

说明:
- 只读取 index.json 与 app/*.json，不修改、不删除旧 JSON。
- 生成的 data.sqlite 必须与 src/main/infra/db/migrations/1796054400000-init-sqlite.ts
  中的表结构保持一致；修改任一处时请同步另一处。
- 脚本不创建 TypeORM 的 migrations 表。首次启动 4.0 时，TypeORM 会创建该表并执行
  使用 CREATE TABLE IF NOT EXISTS 的初始化迁移，已存在的表不会被重建。
"""

import argparse
import json
import os
import re
import sqlite3
import sys
import uuid
from datetime import datetime
from pathlib import Path

DEFAULT_SETTING = {
    "pixel": 1,
    "preview_type": 1,
    "home_path": "",
    "copy_template_id": 0,
    "copy_workflow_id": 0,
    "delete_source_file": 0,
    "ask_delete_source_file": 1,
}

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS "app_meta" (
    "key" text PRIMARY KEY NOT NULL,
    "value" text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS "account" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "platform" integer,
    "name" text,
    "domain" text NOT NULL DEFAULT '',
    "region" text NOT NULL DEFAULT '',
    "access_key_id" text NOT NULL DEFAULT '',
    "access_key_secret" text NOT NULL DEFAULT '',
    "bucket" text NOT NULL DEFAULT ''
);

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
);

CREATE TABLE IF NOT EXISTS "collect" (
    "account_id" integer NOT NULL,
    "id" text NOT NULL,
    "name" text NOT NULL DEFAULT '',
    "path" text NOT NULL DEFAULT '',
    "position" integer NOT NULL DEFAULT 0,
    PRIMARY KEY ("account_id", "id"),
    CONSTRAINT "fk_collect_account" FOREIGN KEY ("account_id")
        REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE TABLE IF NOT EXISTS "template" (
    "account_id" integer NOT NULL,
    "id" integer NOT NULL,
    "name" text NOT NULL DEFAULT '',
    "content" text NOT NULL DEFAULT '',
    "position" integer NOT NULL DEFAULT 0,
    PRIMARY KEY ("account_id", "id"),
    CONSTRAINT "fk_template_account" FOREIGN KEY ("account_id")
        REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE TABLE IF NOT EXISTS "history" (
    "seq" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "account_id" integer NOT NULL,
    "id" text NOT NULL,
    "path" text NOT NULL DEFAULT '',
    "create_time" text NOT NULL DEFAULT '',
    CONSTRAINT "uq_history_account_id" UNIQUE ("account_id", "id"),
    CONSTRAINT "fk_history_account" FOREIGN KEY ("account_id")
        REFERENCES "account" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX IF NOT EXISTS "idx_collect_account_position" ON "collect" ("account_id", "position");
CREATE INDEX IF NOT EXISTS "idx_template_account_position" ON "template" ("account_id", "position");
CREATE INDEX IF NOT EXISTS "idx_history_account_seq" ON "history" ("account_id", "seq");
CREATE INDEX IF NOT EXISTS "idx_history_account_path" ON "history" ("account_id", "path");
"""


class MigrationError(Exception):
    """迁移过程中的可预期错误。"""


def warn(message):
    """输出警告。"""
    print("[migrate] 警告: {}".format(message))


def info(message):
    """输出普通信息。"""
    print("[migrate] {}".format(message))


def default_user_data():
    """根据平台返回 Electron 默认的 UserData 目录。"""
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "oss-browser" / "UserData"
    if os.name == "nt":
        appdata = os.environ.get("APPDATA")
        if not appdata:
            raise MigrationError("找不到 %APPDATA%，请通过 --user-data 指定目录")
        return Path(appdata) / "oss-browser" / "UserData"
    xdg = os.environ.get("XDG_CONFIG_HOME") or str(Path.home() / ".config")
    return Path(xdg) / "oss-browser" / "UserData"


def read_json(path, required=False):
    """读取 JSON 文件；损坏时按 required 决定抛错还是返回 None。"""
    if not path.exists():
        if required:
            raise MigrationError("找不到文件: {}".format(path))
        return None
    try:
        with path.open("r", encoding="utf-8") as fp:
            return json.load(fp)
    except (ValueError, OSError) as error:
        if required:
            raise MigrationError("无法解析 {}: {}".format(path, error))
        warn("无法解析 {}，已跳过: {}".format(path, error))
        return None


def as_text(value, default=""):
    """把值转换成文本。"""
    if value is None:
        return default
    if isinstance(value, str):
        return value
    return str(value)


def as_optional_text(value):
    """把可空字段转换成文本或 None。"""
    if value is None:
        return None
    return as_text(value)


def as_int(value, default):
    """把值转换成整数，失败时返回默认值。"""
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, str) and re.fullmatch(r"-?\d+", value.strip()):
        return int(value.strip())
    return default


def as_int_choice(value, default, allowed):
    """把值转换成限定范围内的整数。"""
    parsed = as_int(value, default)
    return parsed if parsed in allowed else default


def as_bool_int(value, default):
    """把布尔值转换成 SQLite 使用的 0/1。"""
    if isinstance(value, bool):
        return 1 if value else 0
    if isinstance(value, int) and value in (0, 1):
        return value
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in ("true", "1"):
            return 1
        if lowered in ("false", "0"):
            return 0
    return default


def normalize_setting(raw):
    """把 JSON setting 转换成数据库列。"""
    result = dict(DEFAULT_SETTING)
    if not isinstance(raw, dict):
        return result
    result["pixel"] = as_int_choice(raw.get("pixel"), DEFAULT_SETTING["pixel"], (1, 2))
    result["preview_type"] = as_int_choice(raw.get("previewType"), DEFAULT_SETTING["preview_type"], (1, 2))
    result["home_path"] = as_text(raw.get("homePath"), DEFAULT_SETTING["home_path"])
    result["copy_template_id"] = as_int(raw.get("copyTemplateId"), DEFAULT_SETTING["copy_template_id"])
    result["copy_workflow_id"] = as_int(raw.get("copyWorkflowId"), DEFAULT_SETTING["copy_workflow_id"])
    result["delete_source_file"] = as_bool_int(raw.get("deleteSourceFile"), DEFAULT_SETTING["delete_source_file"])
    result["ask_delete_source_file"] = as_bool_int(
        raw.get("askDeleteSourceFile"), DEFAULT_SETTING["ask_delete_source_file"]
    )
    return result


def normalize_accounts(index):
    """归一化 index.json 中的账号列表，返回 (accounts, default_app_id)。"""
    raw_accounts = index.get("accounts")
    if raw_accounts is None:
        raw_accounts = []
    if not isinstance(raw_accounts, list):
        raise MigrationError("index.json 的 accounts 不是数组")

    accounts = []
    used_ids = set()
    valid_ids = [
        as_int(item.get("id"), 0)
        for item in raw_accounts
        if isinstance(item, dict) and as_int(item.get("id"), 0) > 0
    ]
    next_id = (max(valid_ids) if valid_ids else 0) + 1

    for item in raw_accounts:
        if not isinstance(item, dict):
            warn("accounts 中存在非对象项，已跳过")
            continue

        account_id = as_int(item.get("id"), 0)
        if account_id <= 0:
            account_id = next_id
        next_id = max(next_id, account_id + 1)

        if account_id in used_ids:
            raise MigrationError("index.json 中存在重复账号 id: {}".format(account_id))
        used_ids.add(account_id)

        accounts.append(
            {
                "id": account_id,
                "platform": as_int(item.get("platform"), None) if item.get("platform") is not None else None,
                "name": as_optional_text(item.get("name")),
                "domain": as_text(item.get("domain")),
                "region": as_text(item.get("region")),
                "access_key_id": as_text(item.get("accessKeyId")),
                "access_key_secret": as_text(item.get("accessKeySecret")),
                "bucket": as_text(item.get("bucket")),
            }
        )

    default_app_id = as_int(index.get("defaultAppId"), 0)
    if default_app_id not in used_ids:
        default_app_id = accounts[0]["id"] if accounts else 0

    return accounts, default_app_id


def normalize_collect(raw, account_id):
    """归一化收藏列表。"""
    if raw is None:
        return []
    if not isinstance(raw, list):
        warn("账号 {} 的 collect 不是数组，已跳过".format(account_id))
        return []

    result = []
    used_ids = set()
    for position, item in enumerate(raw):
        if not isinstance(item, dict):
            warn("账号 {} 的 collect 中存在非对象项，已跳过".format(account_id))
            continue
        path = as_text(item.get("path"))
        if not path:
            warn("账号 {} 的收藏项缺少 path，已跳过".format(account_id))
            continue
        collect_id = as_text(item.get("id"))
        if not collect_id or collect_id in used_ids:
            collect_id = uuid.uuid4().hex
        used_ids.add(collect_id)
        name = as_text(item.get("name")) or path.rstrip("/").split("/")[-1]
        result.append(
            {
                "account_id": account_id,
                "id": collect_id,
                "name": name,
                "path": path,
                "position": position,
            }
        )
    return result


def normalize_templates(raw, account_id):
    """归一化模板列表。"""
    if raw is None:
        return []
    if not isinstance(raw, list):
        warn("账号 {} 的 templates 不是数组，已跳过".format(account_id))
        return []

    result = []
    used_ids = set()
    valid_ids = [
        as_int(item.get("id"), 0)
        for item in raw
        if isinstance(item, dict) and as_int(item.get("id"), 0) > 0
    ]
    next_id = (max(valid_ids) if valid_ids else 0) + 1

    for position, item in enumerate(raw):
        if not isinstance(item, dict):
            warn("账号 {} 的 templates 中存在非对象项，已跳过".format(account_id))
            continue
        template_id = as_int(item.get("id"), 0)
        if template_id <= 0 or template_id in used_ids:
            template_id = next_id
        next_id = max(next_id, template_id + 1)
        used_ids.add(template_id)
        result.append(
            {
                "account_id": account_id,
                "id": template_id,
                "name": as_text(item.get("name")),
                "content": as_text(item.get("content")),
                "position": position,
            }
        )
    return result


def normalize_history(raw, account_id):
    """归一化历史记录列表。"""
    if raw is None:
        return []
    if not isinstance(raw, list):
        warn("账号 {} 的 history 不是数组，已跳过".format(account_id))
        return []

    result = []
    used_ids = set()
    for item in raw:
        if not isinstance(item, dict):
            warn("账号 {} 的 history 中存在非对象项，已跳过".format(account_id))
            continue
        path = as_text(item.get("path"))
        if not path:
            warn("账号 {} 的历史记录缺少 path，已跳过".format(account_id))
            continue
        history_id = as_text(item.get("id"))
        if not history_id or history_id in used_ids:
            history_id = str(uuid.uuid4())
        used_ids.add(history_id)
        result.append(
            {
                "account_id": account_id,
                "id": history_id,
                "path": path,
                "create_time": as_text(item.get("createTime")),
            }
        )
    return result


def backup_target(target):
    """把已存在的目标库及 WAL 文件重命名备份。"""
    stamp = datetime.now().strftime("%Y%m%d%H%M%S")
    for suffix in ("", "-wal", "-shm"):
        path = Path("{}{}".format(target, suffix))
        if path.exists():
            backup = Path("{}.bak-{}".format(path, stamp))
            path.rename(backup)
            info("已备份 {} -> {}".format(path, backup))


def build_database(user_data, target, force):
    """读取 JSON 并生成目标 SQLite 数据库。"""
    index_path = user_data / "index.json"
    if not user_data.exists():
        raise MigrationError("UserData 目录不存在: {}".format(user_data))
    if not index_path.exists():
        raise MigrationError("找不到 index.json: {}".format(index_path))

    index = read_json(index_path, required=True)
    if not isinstance(index, dict):
        raise MigrationError("index.json 顶层不是对象")

    accounts, default_app_id = normalize_accounts(index)
    account_ids = {item["id"] for item in accounts}
    info("读取到 {} 个账号，defaultAppId={}".format(len(accounts), default_app_id))

    settings = []
    collects = []
    templates = []
    histories = []
    app_dir = user_data / "app"

    if app_dir.exists():
        for json_path in sorted(app_dir.iterdir()):
            if not json_path.is_file() or not re.fullmatch(r"\d+\.json", json_path.name):
                continue
            account_id = int(json_path.stem)
            if account_id not in account_ids:
                warn("app/{}.json 对应的账号不在 index.json 中，已跳过".format(account_id))
                continue

            data = read_json(json_path)
            if not isinstance(data, dict):
                warn("app/{}.json 内容不是对象，已跳过".format(account_id))
                continue

            settings.append({"account_id": account_id, **normalize_setting(data.get("setting"))})
            collects.extend(normalize_collect(data.get("collect"), account_id))
            templates.extend(normalize_templates(data.get("templates"), account_id))
            histories.extend(normalize_history(data.get("history"), account_id))

    # 保证每个账号都有一行 setting，即使 app/<id>.json 缺失。
    setting_account_ids = {item["account_id"] for item in settings}
    for account in accounts:
        if account["id"] not in setting_account_ids:
            settings.append({"account_id": account["id"], **DEFAULT_SETTING})

    if target.exists():
        if not force:
            raise MigrationError(
                "目标数据库已存在: {}\n请先备份/移走它，或加 --force 让脚本自动备份后重建".format(target)
            )
        backup_target(target)

    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_target = Path("{}.tmp".format(target))
    if tmp_target.exists():
        tmp_target.unlink()

    conn = sqlite3.connect(str(tmp_target), isolation_level=None)
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.executescript(SCHEMA_SQL)
        conn.execute("BEGIN")

        if accounts:
            conn.executemany(
                """
                INSERT INTO "account"
                    ("id", "platform", "name", "domain", "region",
                     "access_key_id", "access_key_secret", "bucket")
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        item["id"],
                        item["platform"],
                        item["name"],
                        item["domain"],
                        item["region"],
                        item["access_key_id"],
                        item["access_key_secret"],
                        item["bucket"],
                    )
                    for item in accounts
                ],
            )

        if settings:
            conn.executemany(
                """
                INSERT INTO "setting"
                    ("account_id", "pixel", "preview_type", "home_path",
                     "copy_template_id", "copy_workflow_id",
                     "delete_source_file", "ask_delete_source_file")
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        item["account_id"],
                        item["pixel"],
                        item["preview_type"],
                        item["home_path"],
                        item["copy_template_id"],
                        item["copy_workflow_id"],
                        item["delete_source_file"],
                        item["ask_delete_source_file"],
                    )
                    for item in settings
                ],
            )

        if collects:
            conn.executemany(
                """
                INSERT INTO "collect" ("account_id", "id", "name", "path", "position")
                VALUES (?, ?, ?, ?, ?)
                """,
                [
                    (item["account_id"], item["id"], item["name"], item["path"], item["position"])
                    for item in collects
                ],
            )

        if templates:
            conn.executemany(
                """
                INSERT INTO "template" ("account_id", "id", "name", "content", "position")
                VALUES (?, ?, ?, ?, ?)
                """,
                [
                    (item["account_id"], item["id"], item["name"], item["content"], item["position"])
                    for item in templates
                ],
            )

        if histories:
            conn.executemany(
                """
                INSERT INTO "history" ("account_id", "id", "path", "create_time")
                VALUES (?, ?, ?, ?)
                """,
                [
                    (item["account_id"], item["id"], item["path"], item["create_time"])
                    for item in histories
                ],
            )

        conn.execute(
            'INSERT INTO "app_meta" ("key", "value") VALUES (?, ?)',
            ("defaultAppId", str(default_app_id)),
        )
        conn.execute("COMMIT")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise
    finally:
        conn.close()

    os.replace(str(tmp_target), str(target))
    if os.name != "nt":
        try:
            os.chmod(str(target), 0o600)
        except OSError:
            pass

    return {
        "accounts": len(accounts),
        "settings": len(settings),
        "collects": len(collects),
        "templates": len(templates),
        "histories": len(histories),
        "default_app_id": default_app_id,
    }


def parse_args(argv):
    """解析命令行参数。"""
    parser = argparse.ArgumentParser(description="把 oss-browser 的 JSON 用户数据迁移到 SQLite")
    parser.add_argument(
        "--user-data",
        type=Path,
        default=None,
        help="旧版 UserData 目录（默认根据平台自动推断）",
    )
    parser.add_argument(
        "--db",
        type=Path,
        default=None,
        help="目标 SQLite 文件（默认 <user-data>/data.sqlite）",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="目标数据库已存在时先备份再重建",
    )
    return parser.parse_args(argv)


def main(argv=None):
    """脚本入口。"""
    args = parse_args(argv if argv is not None else sys.argv[1:])
    user_data = args.user_data or default_user_data()
    target = args.db or (user_data / "data.sqlite")

    info("源目录: {}".format(user_data))
    info("目标库: {}".format(target))
    info("请先关闭 oss-browser，再运行本脚本")

    try:
        result = build_database(user_data, target, args.force)
    except MigrationError as error:
        print("[migrate] 失败: {}".format(error), file=sys.stderr)
        return 1
    except (sqlite3.Error, OSError) as error:
        print("[migrate] 数据库写入失败: {}".format(error), file=sys.stderr)
        return 1

    info("迁移完成")
    info(
        "账号 {}，设置 {}，收藏 {}，模板 {}，历史 {}，defaultAppId={}".format(
            result["accounts"],
            result["settings"],
            result["collects"],
            result["templates"],
            result["histories"],
            result["default_app_id"],
        )
    )
    info("旧 JSON 文件未修改；确认数据无误后可自行备份或删除")
    info("现在可以启动 4.0 版本应用")
    return 0


if __name__ == "__main__":
    sys.exit(main())
