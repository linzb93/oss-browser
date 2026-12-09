# History 模块说明文档

## 1. 核心职责

History 模块负责管理和持久化对象存储（OSS）的操作历史记录：

- **记录操作**：自动记录文件的上传（新增）和删除操作。
- **数据查询**：按 `id` 倒序分页查询历史记录。
- **数据同步**：监听 OSS 模块的事件流（`OssEventsService`），直接写入 SQLite。
- **数据清理**：应用每次启动时删除超过保留期（默认 15 天）的历史记录。

## 2. 关键文件索引

- [history.controller.ts](history.controller.ts): IPC 接口层，频道前缀 `history/`（`getList` / `remove`）。
- [history.service.ts](history.service.ts): 核心业务逻辑实现。
  - `get`: 分页查询（委托 `HistoryRepository.findAndCount`）。
  - `add`: 批量写入新记录。
  - `remove`: 按记录 id 删除（渲染层勾选删除）。
  - `removeByPaths`: 按 OSS 路径删除（OSS 文件删除后同步清理）。
  - `cleanExpired`: 清理超过 `RETENTION_DAYS`（15）天的记录。
  - `onApplicationBootstrap`: 启动时调用 `init()` 订阅事件并执行 `cleanExpired()`。
- [history.repository.ts](history.repository.ts): 历史表访问层（分页查询、批量插入、按 id / 路径删除、清理过期）。
- [history.module.ts](history.module.ts): 模块装配，依赖 `OssEventsModule` 的事件。
- [dto/history.dto.ts](dto/history.dto.ts): 入参校验类（`HistoryPageDto`）。
- [../../infra/database/entities/history.entity.ts](../../infra/database/entities/history.entity.ts): `history` 表实体。

## 3. 核心逻辑图解

### 3.1 写入与删除流程

不再维护内存缓存或 2 秒定时刷盘，事件到达后直接写库；批量上传一次事件只执行一条批量 `INSERT`。

```mermaid
flowchart TD
    A["OssEventsService: added$ / removed$"] --> B{操作类型}
    B -- added$ --> C[计算路径列表]
    C --> D[批量 INSERT history]
    B -- removed$ --> E[按 path DELETE]
    D --> F[结束]
    E --> F
```

### 3.2 分页读取

```mermaid
sequenceDiagram
    participant Client as 渲染进程
    participant History as HistoryService
    participant Repo as HistoryRepository
    participant DB as SQLite

    Client->>History: get({ pageIndex, pageSize })
    History->>Repo: findAndCount(accountId, pageIndex, pageSize)
    Repo->>DB: findAndCount(order by id DESC, skip, take)
    DB-->>Repo: rows + totalCount
    Repo-->>History: rows + totalCount
    History-->>Client: { list, totalCount }
```

### 3.3 启动时清理过期记录

```mermaid
sequenceDiagram
    participant Service as HistoryService.onApplicationBootstrap
    participant Repo as HistoryRepository
    participant DB as SQLite

    Service->>Service: cleanExpired()
    Service->>Repo: cleanExpired(cutoff)
    Repo->>DB: DELETE FROM history WHERE create_time <> '' AND create_time < cutoff
    DB-->>Repo: affected 行数
    Repo-->>Service: 删除条数（>0 时打印日志）
```

## 4. 注意事项

1. **数据隔离**：所有查询都带 `account_id = 当前默认账号`，账号切换后自然隔离。
2. **分页顺序**：`id` 是 SQLite 的自增主键（全局唯一、从 1 开始），比 `createTime`（秒级）更稳定，能保证同一秒内多条记录的顺序。
3. **ID 生成**：由数据库自增分配，业务代码不再生成 uuid。
4. **保留期**：`RETENTION_DAYS = 15`，在应用启动时（`onApplicationBootstrap`）清理；`create_time` 为空的遗留数据不参与清理。
5. **事件依赖**：依赖 [../../infra/database](../../infra/database) 与 [../oss/oss.events.ts](../oss/oss.events.ts) 中的 `OssEventsService`（`added$` / `removed$`）。
6. **路径处理**：记录路径时会用 `slash` 统一分隔符并处理路径拼接。
