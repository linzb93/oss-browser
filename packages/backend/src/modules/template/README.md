# Template 模块说明文档

## 1. 核心职责
该模块负责管理用户自定义的模板数据，主要用于生成特定格式的字符串（例如 HTML 代码片段、Markdown 链接等），并支持将处理后的模板内容复制到剪贴板。它提供了模板的增删改查（CRUD）功能，以及基于模板进行变量替换和复制的核心业务逻辑。模板按账号隔离。

## 2. 关键文件索引
- [template.controller.ts](template.controller.ts): IPC 接口层，频道前缀 `template/`（`getDetail` / `getList` / `add` / `edit` / `remove` / `copy`）。
- [template.service.ts](template.service.ts): 核心服务层，封装了所有的模板管理逻辑。
- [template.repository.ts](template.repository.ts): 模板表访问层（列表不读 `content`、详情按 id 查询、新增时首条模板写回 `setting.copyTemplateId`）。
- [template.module.ts](template.module.ts): 模块装配，依赖设置模块（读取复制样式）与工具模块（写剪贴板）。
- [dto/template.dto.ts](dto/template.dto.ts): 入参校验类（`TemplateIdDto` / `AddTemplateDto` / `EditTemplateDto` / `CopyTemplateDto`）。
- [../../infra/database/entities/template.entity.ts](../../infra/database/entities/template.entity.ts): `template` 表实体。

## 3. 核心逻辑图解

### 复制模板流程时序图
```mermaid
sequenceDiagram
    participant Client as 调用方
    participant TemplateService as TemplateService
    participant SettingService as SettingService
    participant Repo as TemplateRepository
    participant DB as 数据库
    participant UtilService as UtilService

    Client->>TemplateService: copy(data)
    TemplateService->>SettingService: get()
    SettingService-->>TemplateService: userSetting (包含 copyTemplateId, pixel)
    TemplateService->>Repo: getDetail(copyTemplateId)
    Repo->>DB: findDetail(accountId, id)
    DB-->>Repo: templateObj
    Repo-->>TemplateService: templateObj
    alt templateObj 不存在
        TemplateService-->>Client: Throw Error("未添加复制模板")
    else templateObj 存在
        TemplateService->>TemplateService: 计算 width/height (根据 pixel 设置)
        TemplateService->>TemplateService: 替换模板变量 (${width}, ${height}, ${url})
        TemplateService->>UtilService: copy(result)
        UtilService-->>Client: 完成复制
    end
```

## 4. 注意事项
- **变量替换**：模板内容支持变量替换，目前支持的变量包括 `${width}`, `${height}`, `${url}`。
- **依赖配置**：`copy` 方法依赖于 `settingService` 中的 `copyTemplateId` 配置，如果该配置无效或对应的模板不存在，操作将失败。
- **性能优化**：`getList` 方法返回的列表中不包含 `content` 字段，以减少数据传输量；如需获取完整内容，需调用 `getDetail`。
- **数据持久化**：数据库操作通过 [../../infra/database](../../infra/database) 的 TypeORM Repository 完成。
- **主键**：`id` 是 SQLite 自增主键（全局唯一、从 1 开始），`account_id` 只表示归属账号；新增模板时不再手工推算编号，而是由数据库分配后再写回 `setting.copy_template_id`。
