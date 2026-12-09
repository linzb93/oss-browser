import { Controller } from '@nestjs/common';
import { Payload } from '@nestjs/microservices';
import { IpcHandle } from '@doubleshot/nest-electron';
import { type FileItem } from '@/types/vo';
import { type OssConfig } from './clients/ali-oss';
import {
    CopyFileDto,
    CopyOnlineFileDto,
    DeleteFilesDto,
    DownloadFilesDto,
    GetBucketsDto,
    GetOssListDto,
    OssPrefixDto,
    RenameFileDto,
    SetCurrentPathDto,
} from './dto/oss-request.dto';
import { OssService } from './oss.service';

/**
 * OSS 模块的 IPC 接口，频道名为 `oss/<方法名>`。
 */
@Controller('oss')
export class OssController {
    constructor(private readonly ossService: OssService) {}

    /**
     * oss/getList：文件列表（支持 prev/next 双向翻页）。
     * @param {GetOssListDto} dto - 分页参数
     * @returns {Promise<{ list: FileItem[]; hasNext: boolean; hasPrev: boolean; page: number }>} 分页结果
     */
    @IpcHandle('getList')
    async getList(@Payload() dto: GetOssListDto): Promise<{
        list: FileItem[];
        hasNext: boolean;
        hasPrev: boolean;
        page: number;
    }> {
        return await this.ossService.getFileList(dto);
    }

    /**
     * oss/addDirectory：创建目录。
     * @param {OssPrefixDto} dto - 目录前缀与名称
     * @returns {Promise<void>}
     */
    @IpcHandle('addDirectory')
    async addDirectory(@Payload() dto: OssPrefixDto): Promise<void> {
        await this.ossService.addDirectory({ prefix: dto.prefix, names: dto.names });
    }

    /**
     * oss/delete：删除对象。
     * @param {DeleteFilesDto} dto - 待删除路径
     * @returns {Promise<any>} 删除结果
     */
    @IpcHandle('delete')
    async delete(@Payload() dto: DeleteFilesDto): Promise<any> {
        return await this.ossService.deleteFile(dto.paths);
    }

    /**
     * oss/getBuckets：按凭据拉取 bucket 列表。
     * @param {GetBucketsDto} dto - 凭据
     * @returns {Promise<{ name: string }[]>} bucket 列表
     */
    @IpcHandle('getBuckets')
    async getBuckets(@Payload() dto: GetBucketsDto): Promise<{ name: string }[]> {
        return await this.ossService.getBuckets(dto as OssConfig);
    }

    /**
     * oss/download：下载对象。
     * @param {DownloadFilesDto} dto - 下载路径
     * @returns {Promise<void>}
     */
    @IpcHandle('download')
    async download(@Payload() dto: DownloadFilesDto): Promise<void> {
        await this.ossService.download(dto.paths);
    }

    /**
     * oss/copy：把对象记到剪贴板，供右键菜单粘贴。
     * @param {CopyFileDto} dto - 文件名与对象 key
     * @returns {Promise<void>}
     */
    @IpcHandle('copy')
    async copy(@Payload() dto: CopyFileDto): Promise<void> {
        this.ossService.setCopiedFile({ name: dto.name, path: dto.path });
    }

    /**
     * oss/rename：重命名对象（服务端复制到新 key 后删除旧 key）。
     * @param {RenameFileDto} dto - 源对象与目标对象 key
     * @returns {Promise<void>}
     */
    @IpcHandle('rename')
    async rename(@Payload() dto: RenameFileDto): Promise<void> {
        await this.ossService.renameFile(dto.source, dto.target);
    }

    /**
     * oss/setCurrentPath：上报当前目录。
     * @param {SetCurrentPathDto} dto - 当前目录
     * @returns {Promise<void>}
     */
    @IpcHandle('setCurrentPath')
    async setCurrentPath(@Payload() dto: SetCurrentPathDto): Promise<void> {
        this.ossService.setCurrentPath(dto.path);
    }

    /**
     * oss/upload：上传文件 / 目录。
     * @param {OssPrefixDto} dto - 目标目录与本地路径
     * @returns {Promise<void>}
     */
    @IpcHandle('upload')
    async upload(@Payload() dto: OssPrefixDto): Promise<void> {
        await this.ossService.upload({ prefix: dto.prefix, names: dto.names });
    }

    /**
     * oss/copyOnlineFile：把在线地址的文件以流的方式上传到当前目录。
     * @param {CopyOnlineFileDto} dto - 目标目录、在线地址与文件名
     * @returns {Promise<void>}
     */
    @IpcHandle('copyOnlineFile')
    async copyOnlineFile(@Payload() dto: CopyOnlineFileDto): Promise<void> {
        await this.ossService.copyOnlineFile(dto);
    }
}
