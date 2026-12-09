import { IsInt, IsOptional, IsString } from 'class-validator';

/**
 * 账号模块的 IPC 请求体定义。
 *
 * 只负责入参校验；持久化结构见 `infra/database/entities/account.entity.ts`。
 */

/**
 * 新增 / 编辑账号。
 *
 * 渲染层保存账号时会带上完整表单，因此除 id 外都按可选处理，
 * 缺省字段在服务层补成默认值。
 */
export class SaveAccountDto {
    /** 账号 id，新增时为空 */
    @IsOptional()
    @IsInt({ message: '账号 id 必须是整数' })
    id?: number;

    /** 平台标识 */
    @IsOptional()
    @IsInt({ message: '平台标识必须是整数' })
    platform?: number;

    /** 账号名称 */
    @IsOptional()
    @IsString({ message: '账号名称必须是字符串' })
    name?: string;

    /** 访问域名 */
    @IsOptional()
    @IsString({ message: '访问域名必须是字符串' })
    domain?: string;

    /** 区域 */
    @IsOptional()
    @IsString({ message: '区域必须是字符串' })
    region?: string;

    /** 访问密钥 ID */
    @IsOptional()
    @IsString({ message: '访问密钥 ID 必须是字符串' })
    accessKeyId?: string;

    /** 访问密钥密钥 */
    @IsOptional()
    @IsString({ message: '访问密钥密钥必须是字符串' })
    accessKeySecret?: string;

    /** 存储桶 */
    @IsOptional()
    @IsString({ message: '存储桶必须是字符串' })
    bucket?: string;
}

/**
 * 切换当前账号：必须带 id。
 */
export class SetCurrentAccountDto extends SaveAccountDto {
    /** 账号 id */
    @IsInt({ message: '账号 id 必须是整数' })
    id!: number;
}

/**
 * 只包含账号 id 的入参。
 */
export class AccountIdDto {
    /** 账号 id */
    @IsInt({ message: '账号 id 必须是整数' })
    id!: number;
}
