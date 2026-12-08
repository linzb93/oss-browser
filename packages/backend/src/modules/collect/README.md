# Collect 模块说明文档

## 1. 核心职责
本模块负责管理用户的“收藏夹”数据。它提供了对收藏项（通常是文件或目录路径）的持久化存储管理，包括获取列表、添加新项以及全量更新列表。数据存储在应用的本地数据库中，与特定的应用实例（App ID）关联。

## 2. 关键文件索引
- [collect.service.ts](collect.service.ts): 核心服务层实现。包含 `get`（获取）、`add`（添加）、`set`（设置）三个主要函数，负责具体的业务逻辑和数据库交互。

## 3. 核心逻辑图解

### 3.1 数据结构
收藏项（Collect Item）主要包含以下字段：
- `id`: 数据库自增主键（全局唯一、从 1 开始），由 SQLite 分配
- `name`: 显示名称 (从路径中解析的文件/目录名)
- `path`: 原始路径字符串
- `position`: 列表顺序，`get` 按它升序返回

### 3.2 添加收藏流程 (Add)
```mermaid
sequenceDiagram
    participant Client as 调用方
    participant Service as Collect Service
    participant DB as SQLite (TypeORM)

    Client->>Service: 调用 add(path)
    Service->>DB: 查询当前默认 App ID
    DB-->>Service: 返回 defaultAppId
    Service->>Service: 解析 path 获取文件名作为 name
    Service->>DB: 查询当前账号最大的 position
    DB-->>Service: 返回 last.position
    Service->>DB: INSERT 一行 {account_id, name, path, position+1}
    Note over DB: id 由 AUTOINCREMENT 生成
    DB-->>Service: 写入完成
    Service-->>Client: void
```

### 3.3 全量保存流程 (Set)
渲染层保存时会提交整个列表，服务端在一个事务里「先删后插」：`id` 重新由数据库分配，
只有 `position` 用于表达顺序。

## 4. 注意事项
1.  **ID 生成策略**：`id` 由 SQLite 自增（`integer PRIMARY KEY AUTOINCREMENT`）分配，全局唯一、从 1 开始，业务代码不再自己生成 ID。
2.  **路径解析**：`name` 字段是通过 `path.split('/').filter(...).at(-1)` 获取的，这意味着它假设路径分隔符为 `/`。在 Windows 环境下如果路径使用 `\` 可能需要注意兼容性（或者前端传递的路径已经标准化为 `/`）。
3.  **数据隔离**：所有操作都依赖于 `defaultAppId`，确保了操作的是当前激活应用的数据。
