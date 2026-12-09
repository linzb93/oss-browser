# 用户设置模块 (Setting Module)

## 1. 核心职责
本模块主要负责管理和持久化用户的应用程序设置。它通过 [../../infra/database](../../infra/database) 的 TypeORM Repository 与 SQLite 交互，确保用户偏好（如预览方式、复制模板、主页路径等）能够被保存和读取。设置按账号存储，账号由 `app_meta` 中的默认账号 ID 决定。

主要功能包括：
- 获取当前账号设置，提供默认值。
- 更新全部或部分设置。
- 单独设置主页路径。

## 2. 关键文件索引
- [setting.controller.ts](setting.controller.ts): IPC 接口层，频道前缀 `setting/`（`get` / `save` / `setHome`）。
- [setting.service.ts](setting.service.ts): 包含所有设置管理的业务逻辑函数（`get`, `set`, `setHome`）。
- [setting.repository.ts](setting.repository.ts): 设置表访问层，按 `accountId` 查询与覆盖保存。
- [setting.module.ts](setting.module.ts): 模块装配，导出 `SettingService` 供模板模块使用。
- [dto/setting.dto.ts](dto/setting.dto.ts): 入参校验类（`SaveSettingDto` / `SetHomeDto`）。
- [../../infra/database/entities/setting.entity.ts](../../infra/database/entities/setting.entity.ts): `setting` 表实体。
- [../../infra/database/defaults.ts](../../infra/database/defaults.ts): `defaultSetting` 默认值唯一来源。

## 3. 核心逻辑图解

### 数据流向图
```mermaid
flowchart LR
    Client[调用方] -->|get()| Service[SettingService]
    Client -->|set()| Service
    Client -->|setHome()| Service

    Service -->|读取 accountId| Meta[(app_meta 表)]
    Service -->|读/写| DB[(SQLite setting 表)]

    subgraph SettingData [设置数据结构]
        pixel
        previewType
        copyTemplateId
        copyWorkflowId
        homePath
        deleteSourceFile
        askDeleteSourceFile
    end

    DB -.-> SettingData
```

### 接口定义 (TypeScript)
```typescript
interface Setting {
    pixel: number;                 // 像素相关设置：1 原图，2 两倍图
    previewType: number;           // 预览类型：1 预览，2 不预览
    copyTemplateId: number;        // 复制模板 ID
    copyWorkflowId: number;        // 复制工作流 ID（工作流表已移除，仅保留设置字段）
    homePath: string;              // 主页路径
    deleteSourceFile: boolean;     // 上传完成后是否删除源文件
    askDeleteSourceFile: boolean;  // 上传完成后是否询问是否删除源文件
}
```

## 4. 注意事项
- 所有操作均依赖 `app_meta.defaultAppId`，意味着设置是绑定在当前默认账号上下文中的。
- `get()` 方法会返回默认值，如果数据库中没有选中账号或不存在设置记录。
- 修改 `Database['setting']` 类型定义时，需同步更新 [../../infra/database/defaults.ts](../../infra/database/defaults.ts) 的默认值。
- `setting` 表的主键是自增的 `id`，`account_id` 上有唯一索引：一个账号仍然只有一行设置，业务代码一律按 `account_id` 定位。
