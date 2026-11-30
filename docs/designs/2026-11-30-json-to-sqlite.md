# 功能：用户数据存储从 JSON(lowdb) 迁移到 SQLite

**日期**：2026-11-30
**状态**：已实现（dev-4.0）
**模块归属**：infra/db、account、setting、collect、template、history、oss

## 背景 / Context

3.x 使用 `lowdb` 把用户数据保存为 `UserData/index.json`（账号、默认账号）和 `UserData/app/<id>.json`
（设置、收藏、模板、历史、工作流）。每次操作都要整文件读入内存后写回，数据量大时效率低，也容易出现
文件级并发写入问题。

4.0 改为 SQLite：

- `better-sqlite3` 作为同步数据库驱动；
- `typeorm` 作为 ORM，负责实体映射与 Migration；
- 数据库文件固定为 `<userData>/UserData/data.sqlite`；
- 旧 JSON 数据由一份独立的 Python 脚本手动迁移。

## 需求

- 使用 `better-sqlite3` + `typeorm` 替换 `lowdb`。
- 账号、设置、收藏、模板、历史记录改为关系表，按 `account_id` 隔离。
- 不再使用 `workflow` 表（该功能已废弃）。
- TypeORM 使用装饰器实体。
- 旧 JSON 不在应用内自动迁移，提供 Python 脚本在目标机器上执行一次。
- 不修改 IPC / 渲染进程；`npm run lint` 通过。

## 方案对比

- 方案 A：保留 `sql(callback)` 兼容层，内部仍整库读写。
    - 优点：业务代码改动最小。
    - 缺点：仍是“JSON 放进 SQLite”，无法利用关系模型与分页，违背迁移目的。
- 方案 B：业务层直接使用 TypeORM Repository + 事务（选定）。
    - 优点：真正的 SQLite 存储；历史记录可分页；事务保证一致性。
    - 缺点：需要逐个改造 service。
- 方案 C：应用启动时自动导入旧 JSON。
    - 优点：用户无感。
    - 缺点：当前只有作者本人使用，自动迁移代码与兼容逻辑没有必要；改为 Python 脚本更可控。

## 最终实现方案

- 选定方案：B + 独立的 Python 迁移脚本。
- 数据库：`UserData/data.sqlite`，WAL 模式，外键开启。
- ORM：TypeORM 装饰器实体（`@Entity` / `@Column` / `@PrimaryColumn` / `@PrimaryGeneratedColumn`）。
- Schema 由 `src/main/infra/db/migrations/1796054400000-init-sqlite.ts` 创建，`synchronize: false`。
- 迁移脚本：`scripts/migrate-json-to-sqlite.py`，读取旧 JSON，生成同 schema 的 SQLite 文件。
- 应用启动时先 `await initDatabase()`，再初始化 history / OSS / 窗口 / IPC。
- IPC 协议、`src/shared/types`、渲染进程均不变。

## 表结构

| 表 | 说明 |
| --- | --- |
| `app_meta` | 全局键值，存 `defaultAppId` |
| `account` | 账号，id 由 SQLite 自增；Python 迁移保留旧 id |
| `setting` | 每个账号一行设置 |
| `collect` | 收藏，复合主键 `(account_id, id)`，`position` 保留顺序 |
| `template` | 模板，复合主键 `(account_id, id)`，`position` 保留顺序 |
| `history` | 历史记录，`seq` 自增用于倒序分页，唯一索引 `(account_id, id)` |

不创建 `workflow` 表。

## 修改点一览（设计层面）

- 新增 `src/main/infra/db/`：实体、默认值、meta、Migration、DataSource 单例。
- 删除 `src/main/infra/sql/` 与 `lowdb` 依赖。
- 改造 `src/main/modules/account|setting|collect|template|history` 的 service。
- 改造 `src/main/modules/oss/adapter/Ali/Impl.ts` 的账号读取。
- `src/main/bootstrap/lifecycle.ts` 增加数据库初始化与失败处理。
- `src/main/types/api.d.ts` 删除 `Database['workflow']` 类型。
- 新增 `scripts/migrate-json-to-sqlite.py`。
- 删除已失效的 `src/main/modules/template/template.service.test.ts`。
- 构建：`electron-builder.config.ts` 增加 `asarUnpack`；`package.json` 增加原生依赖与 `postinstall`。
- 文档：更新架构、模块、构建、开发指南和各模块 README。

## Python 迁移脚本

```bash
python3 scripts/migrate-json-to-sqlite.py
# 或指定目录
python3 scripts/migrate-json-to-sqlite.py --user-data "/path/to/UserData" --db "/path/UserData/data.sqlite"
# 目标已存在时备份重建
python3 scripts/migrate-json-to-sqlite.py --force
```

行为：

- 只读 `index.json` 与 `app/*.json`，不改旧文件。
- 账号保留原 id；缺 id 时补；重复 id 报错。
- `defaultAppId` 优先取 JSON，其次取第一个账号。
- setting 做类型归一化，忽略未知字段。
- 收藏/模板按数组顺序写 `position`；重复 id 重新生成。
- 历史记录缺失 id 时补 UUID；忽略 `workflow`。
- 先写临时文件，成功后 `os.replace`；`--force` 会备份旧 `data.sqlite` 及 WAL 文件。
- 不创建 TypeORM `migrations` 表；应用首次启动时执行 `IF NOT EXISTS` 迁移并记录版本。

## 与现有功能的兼容性

- 所有 IPC 通道、参数、返回结构不变。
- 账号校验、OSS 初始化、模板复制、收藏保存、历史分页/删除等业务语义不变。
- 旧 JSON 原位保留，可回退到 3.x。
- 新账号初始设置改用统一默认值（见下）。

## 行为变化

1. 新账号初始设置：`homePath=''`、`pixel=1`、`copyTemplateId=0`，不再使用旧 `createSqlFile` 的硬编码值。
2. 删除账号会级联删除其 setting/收藏/模板/历史。
3. 删除当前默认账号时 `defaultAppId` 置 0。
4. 历史记录改为即时写库，去掉 2 秒内存缓存。
5. 首次添加模板会正确把 `copyTemplateId` 设为新模板 id。
6. 旧历史记录缺失 id 时由 Python 脚本补 UUID。
7. 旧 setting 未知字段（`templateType`、`isTrusted`、`_vts`）不进入 SQLite。

## 注意事项

- 目标机器需 Node >= 22.13；`better-sqlite3` 必须按 Electron ABI 安装/重建。
- 打包后确认 `app.asar.unpacked/node_modules/better-sqlite3/build/Release/better_sqlite3.node` 存在。
- Python 脚本与 TypeScript Migration 的表结构必须同步修改。
- 数据库文件可备份：关闭应用后复制 `data.sqlite`、`data.sqlite-wal`、`data.sqlite-shm`。
- `accessKeySecret` 仍为明文存储，与旧 JSON 相同。
