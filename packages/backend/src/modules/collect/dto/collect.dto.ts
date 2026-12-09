import { IsInt, IsOptional, IsString } from 'class-validator';

/**
 * 收藏模块的 IPC 请求体定义。
 */

/**
 * 添加收藏：只需要一个路径。
 */
export class AddCollectDto {
    /** 要收藏的 OSS 目录路径 */
    @IsString({ message: '收藏路径必须是字符串' })
    path!: string;
}

/**
 * 收藏项（整体覆盖保存时逐个校验）。
 */
export class CollectItemDto {
    /** 收藏项 id，覆盖保存时由数据库重新分配，可不传 */
    @IsOptional()
    @IsInt({ message: '收藏项 id 必须是整数' })
    id?: number;

    /** 显示名称 */
    @IsOptional()
    @IsString({ message: '收藏项名称必须是字符串' })
    name?: string;

    /** 完整路径 */
    @IsOptional()
    @IsString({ message: '收藏项路径必须是字符串' })
    path?: string;
}
