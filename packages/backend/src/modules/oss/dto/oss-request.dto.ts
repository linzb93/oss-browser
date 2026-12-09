import { IsArray, IsIn, IsInt, IsOptional, IsString } from 'class-validator';

/**
 * OSS 模块的 IPC 请求体定义。
 *
 * 注意：内部的 `AddOptions` 等接口仍在 `modules/oss/oss.dto.ts`（适配器契约），
 * 这里只放渲染层传参用的校验类。
 */

/**
 * 拉取文件列表。
 */
export class GetOssListDto {
    /** 目录前缀 */
    @IsString({ message: '目录前缀必须是字符串' })
    prefix!: string;

    /** 每页条数 */
    @IsInt({ message: '每页条数必须是整数' })
    pageSize!: number;

    /** 翻页方向 */
    @IsIn(['reset', 'next', 'prev'], { message: '翻页方向不合法' })
    direction!: 'reset' | 'next' | 'prev';
}

/**
 * 创建目录 / 上传文件共用的目录信息。
 */
export class OssPrefixDto {
    /** 目标目录，末尾带 `/` */
    @IsString({ message: '目标目录必须是字符串' })
    prefix!: string;

    /** 名称：创建目录时是目录名，上传时是本地路径（多个用逗号分隔） */
    @IsString({ message: '名称必须是字符串' })
    names!: string;

    /** 操作类型，渲染层会带上，主进程不依赖它 */
    @IsOptional()
    @IsString({ message: '类型必须是字符串' })
    type?: string;
}

/**
 * 删除对象。
 */
export class DeleteFilesDto {
    /** 逗号分隔的对象 key，目录以 `/` 结尾 */
    @IsString({ message: '待删除路径必须是字符串' })
    paths!: string;
}

/**
 * 拉取 bucket 列表（保存账号前校验密钥）。
 */
export class GetBucketsDto {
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
 * 下载对象。
 */
export class DownloadFilesDto {
    /** 逗号分隔的对象 key，目录以 `/` 结尾 */
    @IsString({ message: '下载路径必须是字符串' })
    paths!: string;
}

/**
 * 复制对象（记到剪贴板，供右键菜单粘贴）。
 */
export class CopyFileDto {
    /** 文件名 */
    @IsString({ message: '文件名必须是字符串' })
    name!: string;

    /** 对象 key */
    @IsString({ message: '文件路径必须是字符串' })
    path!: string;
}

/**
 * 重命名对象。
 */
export class RenameFileDto {
    /** 源对象 key */
    @IsString({ message: '源路径必须是字符串' })
    source!: string;

    /** 目标对象 key */
    @IsString({ message: '目标路径必须是字符串' })
    target!: string;
}

/**
 * 上报当前目录。
 */
export class SetCurrentPathDto {
    /** 当前目录，末尾带 `/` */
    @IsString({ message: '目录路径必须是字符串' })
    path!: string;
}

/**
 * 复制在线文件。
 */
export class CopyOnlineFileDto {
    /** 目标目录 */
    @IsString({ message: '目标目录必须是字符串' })
    prefix!: string;

    /** 在线地址 */
    @IsString({ message: '在线地址必须是字符串' })
    url!: string;

    /** 重命名后的文件名，不传则使用原名 */
    @IsOptional()
    @IsString({ message: '文件名必须是字符串' })
    name?: string;
}

/**
 * 批量删除历史记录（历史模块使用，放在这里会循环依赖，故单独定义在历史模块）。
 */
export class IdsDto {
    /** id 列表 */
    @IsArray({ message: 'id 列表必须是数组' })
    @IsInt({ each: true, message: 'id 必须是整数' })
    ids!: number[];
}
