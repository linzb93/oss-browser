import { Controller } from '@nestjs/common';
import { Payload } from '@nestjs/microservices';
import { IpcHandle } from '@doubleshot/nest-electron';
import { CopyDto, DownloadUrlsDto, OpenDto, RemoveLocalFilesDto } from './dto/util.dto';
import { UtilService } from './util.service';

/**
 * 工具模块的 IPC 接口，频道名为 `util/<方法名>`。
 */
@Controller('util')
export class UtilController {
    constructor(private readonly utilService: UtilService) {}

    /**
     * util/copy：复制文本到剪贴板。
     * @param {CopyDto} dto - 复制内容
     * @returns {void}
     */
    @IpcHandle('copy')
    copy(@Payload() dto: CopyDto): void {
        this.utilService.copy(dto.content);
    }

    /**
     * util/download：按在线地址下载。
     * @param {DownloadUrlsDto} dto - 在线地址
     * @returns {Promise<void>}
     */
    @IpcHandle('download')
    async download(@Payload() dto: DownloadUrlsDto): Promise<void> {
        await this.utilService.downloadUrls(dto.url);
    }

    /**
     * util/open：打开网页或本地路径。
     * @param {OpenDto} dto - 打开方式与地址
     * @returns {Promise<void>}
     */
    @IpcHandle('open')
    async open(@Payload() dto: OpenDto): Promise<void> {
        await this.utilService.open(dto.type, dto.url);
    }

    /**
     * util/removeLocalFiles：删除本地源文件（上传完成后按设置删除）。
     * @param {RemoveLocalFilesDto} dto - 本地路径列表
     * @returns {Promise<void>}
     */
    @IpcHandle('removeLocalFiles')
    async removeLocalFiles(@Payload() dto: RemoveLocalFilesDto): Promise<void> {
        await this.utilService.removeLocalFiles(dto.paths);
    }
}
