import { Controller } from '@nestjs/common';
import { Payload } from '@nestjs/microservices';
import { IpcHandle } from '@doubleshot/nest-electron';
import { type Database } from '@/types/api';
import { HistoryPageDto } from './dto/history.dto';
import { HistoryService } from './history.service';

/**
 * 历史模块的 IPC 接口，频道名为 `history/<方法名>`。
 */
@Controller('history')
export class HistoryController {
    constructor(private readonly historyService: HistoryService) {}

    /**
     * history/getList：分页拉取上传历史。
     * @param {HistoryPageDto} dto - 分页参数
     * @returns {Promise<{ list: Database['history']; totalCount: number }>} 当前页数据与总数
     */
    @IpcHandle('getList')
    async getList(@Payload() dto: HistoryPageDto): Promise<{ list: Database['history']; totalCount: number }> {
        return await this.historyService.get(dto);
    }

    /**
     * history/remove：按 id 删除历史记录。
     * @param {number[]} ids - 历史记录 id 列表
     * @returns {Promise<void>}
     */
    @IpcHandle('remove')
    async remove(@Payload() ids: number[]): Promise<void> {
        await this.historyService.remove(ids ?? []);
    }
}
