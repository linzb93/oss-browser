# Collect 模块说明文档

## 1. 核心职责
本模块负责管理用户的“收藏夹”数据。它提供了对收藏项（通常是文件或目录路径）的持久化存储管理，包括获取列表、添加新项以及全量更新列表。数据存储在应用的本地数据库中，并按当前默认账号隔离。

## 2. 关键文件索引
- [collect.controller.ts](collect.controller.ts): IPC 接口层，频道前缀 `collect/`（`getList` / `add` / `set`）。
- [collect.service.ts](collect.service.ts): 核心服务层实现。包含 `get`（获取）、`add`（添加）、`set`（设置）三个主要函数，负责具体的业务逻辑。
- [collect.repository.ts](collect.repository.ts): 收藏项访问层，负责任务的数据库读写（按 `position` 排序、整体覆盖替换）。
- [collect.module.ts](collect.module.ts): 模块装配。
- [dto/collect.dto.ts](dto/collect.dto.ts): 入参校验类（`AddCollectDto` / `CollectItemDto`）。
- [../../infra/database/entities/collect.entity.ts](../../infra/database/entities/collect.entity.ts): `collect` 表实体。

## 3. 核心逻辑图解

### 3.1 数据结构
收藏项（Collect Item）在数据库中的字段如下：
- `id`: 数据库自增主键（全局唯一、从 1 开始），由 SQLite 分配
- `accountId`: 归属账号 id
- `name`: 显示名称 (从路径中解析的文件/目录名)
- `path`: 原始路径字符串
- `position`: 列表顺序，`get` 按它升序返回

> 说明：对外返回的 `CollectItem` 只包含 `id` / `name` / `path` 三个字段，`position` 和 `accountId` 属于数据库内部字段，不作为业务数据返回。

### 3.2 添加收藏流程 (Add)
```mermaid
sequenceDiagram
    participant Client as 调用方
    participant Service as CollectService
    participant Repo as CollectRepository
    participant DB as SQLite (TypeORM)

    Client->>Service: 调用 add(path)
    Service->>Repo: 查询当前默认账号 id（AppMetaRepository）
    Repo-->>Service: 返回 accountId
    Service->>Service: 解析 path 获取文件名作为 name
    Service->>Repo: 查询当前账号最大的 position
    Repo-->>Service: 返回 last.position
    Service->>Repo: insert { accountId, name, path, position+1 }
    Note over Repo: id 由 AUTOINCREMENT 生成
    Repo-->>Service: 写入完成
    Service-->>Client: void
```

### 3.3 全量保存流程 (Set)
渲染层保存时会提交整个列表，服务端在一个事务里「先删后插」：`id` 重新由数据库分配，
只有 `position` 用于表达顺序。

## 4. 注意事项
1.  **ID 生成策略**：`id` 由 SQLite 自增（`integer PRIMARY KEY AUTOINCREMENT`）分配，全局唯一、从 1 开始，业务代码不再自己生成 ID。
2.  **路径解析**：`name` 字段是通过 `path.split('/').filter(...).at(-1)` 获取的，这意味着它假设路径分隔符为 `/`。在 Windows 环境下如果路径使用 `\` 可能需要注意兼容性（或者前端传递的路径已经标准化为 `/`）。
3.  **数据隔离**：所有操作都依赖于当前默认账号 id（`app_meta.defaultAppId`），确保了操作的是当前激活账号的数据。
