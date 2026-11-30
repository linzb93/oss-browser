# History 模块说明文档

## 1. 核心职责

History 模块负责管理和持久化对象存储（OSS）的操作历史记录：

- **记录操作**：自动记录文件的上传（新增）和删除操作。
- **数据查询**：按 `seq` 倒序分页查询历史记录。
- **数据同步**：监听 OSS 模块的事件流，直接写入 SQLite。

## 2. 关键文件索引

- [history.service.ts](history.service.ts): 核心业务逻辑实现。
  - `get`: 使用 TypeORM `findAndCount` 分页查询。
  - `add`: 批量写入新记录。
  - `remove`: 按记录 ID 或路径删除。
  - `init`: 订阅 `ossEvents` 的 `add`/`remove` 事件。

## 3. 核心逻辑图解

### 3.1 写入流程

不再维护内存缓存或 2 秒定时刷盘，事件到达后直接写库；批量上传一次事件只执行一条批量 `INSERT`。

```mermaid
flowchart TD
    A[ossEvents: add / remove] --> B{操作类型}
    B -- add --> C[计算路径列表]
    C --> D[批量 INSERT history]
    B -- remove --> E[按 id 或 path DELETE]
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
    History->>DB: findAndCount(order by seq DESC, skip, take)
    DB-->>History: rows + totalCount
    History-->>Client: { list, totalCount }
```

## 4. 注意事项

1. **数据隔离**：所有查询都带 `account_id = 当前默认账号`，账号切换后自然隔离。
2. **分页顺序**：`seq` 是 SQLite 自增主键，比 `createTime`（秒级）更稳定，能保证同一秒内多条记录的顺序。
3. **事件依赖**：依赖 `src/main/infra/db` 与 `../oss/oss.repository` 中的 `ossEvents`。
4. **路径处理**：记录路径时会用 `slash` 统一分隔符并处理路径拼接。
5. **ID**：新记录使用 `uuid.v4()`；Python 迁移脚本会为旧记录补齐缺失的 ID。
