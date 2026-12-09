import { IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';

/**
 * 设置模块的 IPC 请求体定义。
 */

/**
 * 保存设置。
 *
 * 渲染层会把整份设置表单发过来，因此所有字段都按可选处理，
 * 未传的字段在服务层用默认值补齐。
 */
export class SaveSettingDto {
    /** 倍率：1 原图，2 两倍图 */
    @IsOptional()
    @IsInt({ message: '倍率必须是整数' })
    pixel?: 1 | 2;

    /** 是否预览图片：1 预览，2 不预览 */
    @IsOptional()
    @IsInt({ message: '预览类型必须是整数' })
    previewType?: 1 | 2;

    /** 默认首页地址 */
    @IsOptional()
    @IsString({ message: '首页地址必须是字符串' })
    homePath?: string;

    /** 复制模板 ID */
    @IsOptional()
    @IsInt({ message: '复制模板 ID 必须是整数' })
    copyTemplateId?: number;

    /** 复制工作流 ID */
    @IsOptional()
    @IsInt({ message: '复制工作流 ID 必须是整数' })
    copyWorkflowId?: number;

    /** 上传完成后是否删除源文件 */
    @IsOptional()
    @IsBoolean({ message: '删除源文件开关必须是布尔值' })
    deleteSourceFile?: boolean;

    /** 上传完成后是否询问是否删除源文件 */
    @IsOptional()
    @IsBoolean({ message: '询问删除源文件开关必须是布尔值' })
    askDeleteSourceFile?: boolean;
}

/**
 * 只设置首页地址。
 */
export class SetHomeDto {
    /** 首页地址 */
    @IsString({ message: '首页地址必须是字符串' })
    path!: string;
}
