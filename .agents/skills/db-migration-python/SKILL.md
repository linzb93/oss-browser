---
name: 'db-migration-python'
description: "任何要改 SQLite 表结构或表数据的任务（建表/加列/改索引/删表、插入/更新/删除数据），必须先把变更写成 python 脚本放进 scripts/db-migrations/，再用 python scripts/db-migrate.py 本地执行。脚本执行后不删除、不手工提交，执行记录写在数据库的 _schema_migrations 表里；别的机器 git pull 时由 husky 的 post-merge 钩子自动补执行新增的脚本。"
---

# 数据库变更用 python 迁移脚本

本 skill 约束「怎么改 `<userData>/UserData/data.sqlite`」：**先写 python 脚本 → 本机执行 → 保留脚本**。

- 脚本执行完**不删除**，一直留在仓库里；
- 「哪些已经执行过」记录在数据库内的 `_schema_migrations` 表里，不靠删文件来判断；
- 别的机器 `git pull` 后，husky 的 `post-merge` 钩子会执行本机还没执行过的脚本，所以
  换电脑不需要任何手工操作，也不会把已经跑过的数据/结构再改一遍。

## 适用场景（触发条件）

任务里只要涉及**写**数据库，就必须走本流程，包括但不限于：

- 表结构：建表、加列、改列类型、加索引、改表名、删表
- 表数据：INSERT / UPDATE / DELETE、批量导入、修历史数据、补默认值
- 明确提到 `data.sqlite`、SQLite、`CREATE TABLE`、`ALTER TABLE`

不适用：纯查询（SELECT）不需要建脚本。

## 硬性规则

1. **先写代码再执行**。禁止用 sqlite3 命令行 / 数据库 GUI / 手敲 SQL 直接改库；也禁止在 TS/JS
   里临时执行一句 DDL 绕过本流程 —— 那样另一台电脑无从得知这次变更。
2. **不碰 git**。写完脚本、跑完就结束，不要 `git add` / `git commit` / `git push`，由用户自己提交。
   完成后向用户报告脚本路径与执行结果即可。
3. **执行完不要删除脚本**。删除脚本 = 删掉这台机器以后重建数据库的依据。
4. **脚本必须幂等**。同一台机器可能因为上次中途失败而重跑；换机器/删库后会从头重放：
   用 `CREATE TABLE IF NOT EXISTS`、`INSERT OR IGNORE`、先 SELECT 再决定，重复执行不报错、不重复写数据。
5. **一个脚本只做一件事**；已经执行过的历史脚本不要再改（`list` 会提示"内容已变更"），
   要修正就新加一个脚本。
6. **表结构变更同步实体**：改完库要同步 `src/main/infra/db/entities/*.ts`（TypeORM 实体）和
   `src/main/types/api.d.ts`，否则业务代码读到的字段和表对不上。

## 目录与命名

- 位置：`scripts/db-migrations/`
- 文件名：`YYYYMMDD-HHmmss-<说明>.py`，例：`20261201-101500-add-account-remark.py`
- 说明部分只允许小写字母、数字、连字符（`^[a-z0-9]+(-[a-z0-9]+)*$`），避免跨平台/大小写问题
- 按文件名升序执行，所以时间戳前缀同时决定了顺序
- `_` 开头的文件（如 `_template.py`）不参与执行，可直接复制当模板

## 数据库位置

应用里的路径是 `src/main/shared/constants/path.ts` 的 `dbPath = <userData>/UserData/data.sqlite`：

| 运行方式 | 路径 |
| --- | --- |
| 开发（`npm run dev`） | Windows `%APPDATA%\oss-browser\UserData\data.sqlite`；macOS `~/Library/Application Support/oss-browser/UserData/data.sqlite`；Linux `~/.config/oss-browser/UserData/data.sqlite` |
| 安装包（productName） | 同上，目录名换成 `Ali OSS Browser` |

执行器的定位顺序：`--db` 参数 > 环境变量 `OSS_BROWSER_DB` > 上面几个候选里**最近修改**的那个。
脚本内部只从环境变量 `OSS_BROWSER_DB` 取路径（由执行器注入），不要写死绝对路径。

## 脚本写法

最小示例（建表）：

```python
import os
import sqlite3
import sys


def main() -> int:
    conn = sqlite3.connect(os.environ["OSS_BROWSER_DB"], isolation_level=None)
    try:
        conn.execute("BEGIN")
        try:
            conn.execute(
                'CREATE TABLE IF NOT EXISTS "demo" ('
                ' "id" integer PRIMARY KEY NOT NULL,'
                " \"name\" text NOT NULL DEFAULT ''"
                ")"
            )
            conn.execute("COMMIT")
        except BaseException:
            conn.execute("ROLLBACK")
            raise
    finally:
        conn.close()
    print("[ok] demo 表已就绪")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

加列（只在没有该列时加，SQLite 的 `ADD COLUMN` 不支持 `IF NOT EXISTS`）：

```python
    cols = [row[1] for row in conn.execute('PRAGMA table_info("account")')]
    if "remark" not in cols:
        conn.execute('ALTER TABLE "account" ADD COLUMN "remark" text NOT NULL DEFAULT \'\'')
```

数据回填（幂等）：

```python
    conn.execute('UPDATE "setting" SET "pixel" = 1 WHERE "pixel" IS NULL OR "pixel" NOT IN (1, 2)')
```

要点：

- 事务包裹，出错 `ROLLBACK` 后抛出，非 0 退出会让执行器停下并且**不记录**该脚本，修好可重跑；
- 打印做了什么，`git pull` 时的输出里能看到；
- 只依赖标准库 `sqlite3`，不要 `import better_sqlite3` / 不要依赖 Electron 运行时；
- 布尔值在 SQLite 里存 0/1，脚本里直接写 0/1。

## 标准流程（按这个顺序）

```bash
# 1. 写脚本（可复制模板）
cp scripts/db-migrations/_template.py scripts/db-migrations/20261201-101500-add-account-remark.py
#    然后编辑成实际变更

# 2. 在本机执行
python scripts/db-migrate.py list        # 看当前状态
python scripts/db-migrate.py --dry-run   # 只预览
python scripts/db-migrate.py             # 真正执行

# 3. 到此结束：
#    - 不要 git add / commit / push（由用户自己提交）
#    - 不要删除脚本
```

完成后向用户说明：改了哪个脚本、执行结果如何，剩下的提交推送由用户处理。

## 另一台电脑上发生什么

`git pull`（走 merge）后，`.husky/post-merge` 会自动运行 `python scripts/db-migrate.py`：

- 只执行该数据库里 `_schema_migrations` 没有记录的新脚本，已执行过的跳过；
- 全部成功 → 打印 `[ok] 已执行 N 个迁移脚本`；
- 某个脚本失败 → 停在该脚本、不记录、钩子只提示不阻断 pull；修好后手动执行
  `python scripts/db-migrate.py` 即可；
- 找不到 `python` → 跳过迁移并打印提示（Windows 上确保 `python` 在 PATH 里）。

## 常用命令

| 目的 | 命令 |
| --- | --- |
| 执行所有未执行的迁移 | `python scripts/db-migrate.py` |
| 查看脚本与状态 | `python scripts/db-migrate.py list` |
| 只预览不写库 | `python scripts/db-migrate.py --dry-run` |
| 指定数据库 | `python scripts/db-migrate.py --db D:/some/other/data.sqlite` |
| 忽略记录全部重跑（谨慎） | `python scripts/db-migrate.py --force` |
| 已有库把脚本标记为已执行 | `python scripts/db-migrate.py --baseline` |
| 单跑某个脚本 | 一般不用，除非手动 `set OSS_BROWSER_DB=...` 后 `python scripts/db-migrations/xxx.py` |

## 注意事项

- **迁移前关掉应用**：应用启动后就持有连接，虽然执行器设了 5 秒 `busy_timeout`，但结构变更等
  应用释放连接更稳。
- **`git pull --rebase` 不会触发 post-merge**（走的是 `post-rewrite`），需要迁移时手动跑
  `python scripts/db-migrate.py`；下次 merge pull 时钩子会照常补上没执行的那些。
- **删掉 `data.sqlite` 就等于重置**：下次执行会按文件名顺序把所有脚本重放一遍，这就是新机器/
  新用户重建表结构的方式（所以脚本必须幂等、保留在仓库里）。
- **列表里出现"已执行"的脚本是正常状态**，不要手动删记录行；只有清空 `_schema_migrations`
  才会重跑（调试时用，见 `--force`）。
- **失败不会留下记录**：脚本中途失败时已执行的部分可能留在库里（例如建了一半的表），
  写脚本时优先用 `IF NOT EXISTS` 或先判断，便于重跑。
- **TypeORM 的 `synchronize` 必须保持 `false`**，表结构只由迁移脚本维护；数据库里遗留的
  TypeORM `migrations` 表已不再使用，不要往里面写东西。
- **备份**：复制 `data.sqlite` 时连同 `data.sqlite-wal`、`data.sqlite-shm` 一起复制（应用关闭后）。
