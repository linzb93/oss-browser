import { IsInt, IsOptional, IsString } from 'class-validator';

/**
 * 模板模块的 IPC 请求体定义。
 */

/**
 * 只包含模板 id 的入参。
 */
export class TemplateIdDto {
    /** 模板 id */
    @IsInt({ message: '模板 id 必须是整数' })
    id!: number;
}

/**
 * 新增模板。
 */
export class AddTemplateDto {
    /** 模板名称 */
    @IsString({ message: '模板名称必须是字符串' })
    name!: string;

    /** 模板内容 */
    @IsString({ message: '模板内容必须是字符串' })
    content!: string;
}

/**
 * 编辑模板。
 */
export class EditTemplateDto extends TemplateIdDto {
    /** 模板名称 */
    @IsOptional()
    @IsString({ message: '模板名称必须是字符串' })
    name?: string;

    /** 模板内容 */
    @IsOptional()
    @IsString({ message: '模板内容必须是字符串' })
    content?: string;
}

/**
 * 复制样式：宽高与在线地址。
 */
export class CopyTemplateDto {
    /** 图片宽度 */
    @IsInt({ message: '宽度必须是整数' })
    width!: number;

    /** 图片高度 */
    @IsInt({ message: '高度必须是整数' })
    height!: number;

    /** 图片在线地址 */
    @IsString({ message: '地址必须是字符串' })
    url!: string;
}
