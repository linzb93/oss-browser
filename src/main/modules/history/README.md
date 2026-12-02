# History 模块说明文档

## 1. 核心职责

History 模块负责管理和持久化对象存储（OSS）的操作历史记录：

- **记录操作**：自动记录文件的上传（新增）和删除操作。
- **数据查询**：按 `id` 倒序分页查询历史记录。
- **数据同步**：监听 OSS 模块的事件流，直接写入 SQLite。
- **数据清理**：应用每次启动时删除超过保留期（默认 15 天）的历史记录。

## 2. 关键文件索引

- [history.service.ts](history.service.ts): 核心业务逻辑实现。
  - `get`: 使用 TypeORM `findAndCount` 分页查询。
  - `add`: 批量写入新记录。
  - `remove`: 按记录 id 删除（渲染层勾选删除）。
  - `removeByPaths`: 按 OSS 路径删除（OSS 文件删除后同步清理）。
  - `cleanExpired`: 清理超过 `RETENTION_DAYS`（15）天的记录，启动时调用。
  - `init`: 订阅 `ossEvents` 的 `add`/`remove` 事件。
- [../../bootstrap/lifecycle.ts](../../bootstrap/lifecycle.ts): 启动流程，`initDatabase()` 之后调用 `cleanExpired()`。

## 3. 核心逻辑图解

### 3.1 写入与删除流程

不再维护内存缓存或 2 秒定时刷盘，事件到达后直接写库；批量上传一次事件只执行一条批量 `INSERT`。

```mermaid
flowchart TD
    A[ossEvents: add / remove] --> B{操作类型}
    B -- add --> C[计算路径列表]
    C --> D[批量 INSERT history]
    B -- remove --> E[按 path DELETE]
    D --> F[结束]
    E --> F
```

### 3.2 分页读取

```mermaid
sequenceDiagram
    participant Client as 渲染进程
    participant History as History Service
    participant DB as SQLite

    Client->>History: get({ pageIndex, pageSize })
    History->>DB: findAndCount(order by id DESC, skip, take)
    DB-->>History: rows + totalCount
    History-->>Client: { list, totalCount }
```

### 3.3 启动时清理过期记录

```mermaid
sequenceDiagram
    participant Lifecycle as bootstrap/lifecycle
    participant History as History Service
    participant DB as SQLite

    Lifecycle->>History: cleanExpired()
    History->>History: cutoff = 今天 - 15 天
    History->>DB: DELETE FROM history WHERE create_time <> '' AND create_time < cutoff
    DB-->>History: affected 行数
    History-->>Lifecycle: 删除条数（>0 时打印日志）
```

## 4. 注意事项

1. **数据隔离**：所有查询都带 `account_id = 当前默认账号`，账号切换后自然隔离。
2. **分页顺序**：`id` 是 SQLite 的自增主键（全局唯一、从 1 开始），比 `createTime`（秒级）更稳定，能保证同一秒内多条记录的顺序。
3. **ID 生成**：由数据库自增分配，业务代码不再生成 uuid。
4. **保留期**：`RETENTION_DAYS = 15`，在应用启动时清理；`create_time` 为空的遗留数据不参与清理。
5. **事件依赖**：依赖 `src/main/infra/db` 与 `../oss/oss.repository` 中的 `ossEvents`。
6. **路径处理**：记录路径时会用 `slash` 统一分隔符并处理路径拼接。
