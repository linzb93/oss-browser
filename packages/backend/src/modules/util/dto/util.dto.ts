import { IsArray, IsIn, IsString } from 'class-validator';

/**
 * 工具模块的 IPC 请求体定义。
 */

/**
 * 复制文本到剪贴板。
 */
export class CopyDto {
    /** 要复制的内容 */
    @IsString({ message: '复制内容必须是字符串' })
    content!: string;
}

/**
 * 按在线地址下载。
 */
export class DownloadUrlsDto {
    /** 在线地址，多个用逗号分隔 */
    @IsString({ message: '下载地址必须是字符串' })
    url!: string;
}

/**
 * 打开网页或本地路径。
 */
export class OpenDto {
    /** 打开方式：本地路径 / 网页 / vscode */
    @IsIn(['path', 'web', 'vscode'], { message: '打开方式不合法' })
    type!: 'path' | 'web' | 'vscode';

    /** 目标地址，多个用逗号分隔 */
    @IsString({ message: '地址必须是字符串' })
    url!: string;
}

/**
 * 删除本地源文件。
 */
export class RemoveLocalFilesDto {
    /** 本地绝对路径列表 */
    @IsArray({ message: '文件路径必须是数组' })
    @IsString({ each: true, message: '文件路径必须是字符串' })
    paths!: string[];
}
