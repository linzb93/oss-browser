# Account 模块说明文档

## 1. 核心职责
Account 模块负责管理用户账户信息（增删改查）与默认账号 ID，数据存储在 SQLite 的 `account` / `setting` / `app_meta` 表中，并与 OSS 模块交互完成账号校验和初始化。

## 2. 关键文件索引
- [account.service.ts](account.service.ts): 账户管理、默认账号切换、账号删除。
- `src/main/infra/db/entities/account.entity.ts`: `account` 表实体。
- `src/main/infra/db/meta.ts`: `app_meta.defaultAppId` 的读写。

## 3. 核心逻辑图解

### 保存账户流程 (Save Account)
```mermaid
sequenceDiagram
    participant Caller as 调用者
    participant AccountService as Account Service
    participant OSSService as OSS Service
    participant DB as SQLite (TypeORM)

    Caller->>AccountService: save(params)
    AccountService->>OSSService: validate(params)
    alt 验证失败
        OSSService-->>AccountService: 抛出错误
        AccountService-->>Caller: 抛出错误
    else 验证成功
        AccountService->>DB: transaction()
        alt 账户已存在 (Update)
            DB->>DB: update account
        else 账户不存在 (Create)
            DB->>DB: insert account
            DB->>DB: insert setting 默认行
            DB->>DB: app_meta.defaultAppId = 新 id
        end
        AccountService-->>Caller: 完成
    end
```

### 设置默认应用 ID 流程 (Set Default App ID)
```mermaid
sequenceDiagram
    participant Caller as 调用者
    participant AccountService as Account Service
    participant DB as SQLite (TypeORM)
    participant OSSService as OSS Service

    Caller->>AccountService: setDefaultAppId(id)
    AccountService->>DB: app_meta.defaultAppId = id
    opt id 存在
        AccountService->>OSSService: init()
    end
    AccountService-->>Caller: 完成
```

## 4. 注意事项
- **依赖关系**：本模块依赖 `src/main/infra/db` 的 Repository 与 `app_meta` 工具，依赖 `../oss/oss.service` 进行参数验证 (`validate`) 和服务初始化 (`init`)。
- **ID 生成**：`account.id` 由 SQLite `AUTOINCREMENT` 生成；Python 迁移脚本会保留旧账号 id。
- **删除账号**：外键 `ON DELETE CASCADE` 会级联删除该账号的 setting/收藏/模板/历史；删除当前默认账号时会把 `defaultAppId` 置 0。
- **默认设置**：新账号会插入 `src/main/infra/db/defaults.ts` 中的 `defaultSetting`，不再使用旧 JSON 的硬编码值。
