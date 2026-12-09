# Account 模块说明文档

## 1. 核心职责
Account 模块负责管理用户账户信息（增删改查）与默认账号 ID，数据存储在 SQLite 的 `account` / `setting` / `app_meta` 表中。保存账号前会用临时凭据校验密钥是否可用；账号或默认账号变更后通过 `AccountEventsService` 通知订阅方（OSS 适配器重新初始化）。

## 2. 关键文件索引
- [account.controller.ts](account.controller.ts): IPC 接口层，频道前缀 `account/`（`getList` / `getItem` / `getCurrent` / `setCurrent` / `save` / `getDefaultAppId` / `setDefaultAppId` / `remove`）。
- [account.service.ts](account.service.ts): 账户管理、默认账号切换、账号删除等业务逻辑。
- [account.repository.ts](account.repository.ts): 账号表访问层；新增账号时在同一个事务里写入账号行、默认设置行与默认账号 ID。
- [account.events.ts](account.events.ts): `AccountEventsService`，用 RxJS `Subject` 广播「当前账号切换」「默认账号变更」事件。
- [account.module.ts](account.module.ts): 模块装配，导出 `AccountService` 与 `AccountEventsService` 供 OSS 模块使用。
- [dto/account.dto.ts](dto/account.dto.ts): 入参校验类（`SaveAccountDto` / `SetCurrentAccountDto` / `AccountIdDto`）。
- [../../infra/database/entities/account.entity.ts](../../infra/database/entities/account.entity.ts): `account` 表实体。
- [../../infra/database/app-meta.repository.ts](../../infra/database/app-meta.repository.ts): `app_meta.defaultAppId` 的读写。
- [../../infra/database/defaults.ts](../../infra/database/defaults.ts): `defaultSetting` 默认设置来源。

## 3. 核心逻辑图解

### 保存账户流程 (Save Account)
```mermaid
sequenceDiagram
    participant Caller as 调用者
    participant AccountService as AccountService
    participant AliOssService as AliOssService
    participant Repo as AccountRepository
    participant DB as SQLite (TypeORM)

    Caller->>AccountService: save(params)
    AccountService->>AliOssService: validate(params)
    alt 验证失败
        AliOssService-->>AccountService: 抛出错误
        AccountService-->>Caller: 抛出错误
    else 验证成功
        AccountService->>Repo: 记录已存在 ? update : createWithDefaults
        Repo->>DB: transaction()
        alt 账户已存在 (Update)
            DB->>DB: update account
        else 账户不存在 (Create)
            DB->>DB: insert account
            DB->>DB: insert setting 默认行 (defaultSetting)
            DB->>DB: app_meta.defaultAppId = 新 id
        end
        AccountService-->>Caller: 完成
    end
```

### 设置默认应用 ID 流程 (Set Default App ID)
```mermaid
sequenceDiagram
    participant Caller as 调用者
    participant AccountService as AccountService
    participant AppMeta as AppMetaRepository
    participant Events as AccountEventsService
    participant Oss as OssService

    Caller->>AccountService: setDefaultAppId(id)
    AccountService->>AppMeta: setDefaultAppId(id)
    opt id 存在
        AccountService->>Events: emitDefaultChanged(id)
        Events-->>Oss: defaultChanged$ 订阅回调 → 重新 init()
    end
    AccountService-->>Caller: 完成
```

## 4. 注意事项
- **依赖关系**：本模块依赖 [../../infra/database](../../infra/database) 的 `AccountRepository` / `AppMetaRepository`，依赖 `AliOssService`（`src/infra/ali-oss/ali-oss.service.ts`）在保存前做密钥校验 (`validate`)。OSS 适配器的重新初始化不再由本模块直接调用，而是通过 `AccountEventsService` 的事件由 OSS 模块订阅完成。
- **ID 生成**：`account.id` 由 SQLite `AUTOINCREMENT` 生成；Python 迁移脚本会保留旧账号 id。
- **删除账号**：外键 `ON DELETE CASCADE` 会级联删除该账号的 setting/收藏/模板/历史；删除当前默认账号时会把 `defaultAppId` 置 0。
- **默认设置**：新账号会插入 [../../infra/database/defaults.ts](../../infra/database/defaults.ts) 中的 `defaultSetting`。
