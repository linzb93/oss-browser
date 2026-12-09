import { Controller } from '@nestjs/common';
import { Payload } from '@nestjs/microservices';
import { IpcHandle } from '@doubleshot/nest-electron';
import { type Database } from '@/types/api';
import { CollectService } from './collect.service';
import { AddCollectDto, CollectItemDto } from './dto/collect.dto';

/**
 * 收藏模块的 IPC 接口，频道名为 `collect/<方法名>`。
 */
@Controller('collect')
export class CollectController {
    constructor(private readonly collectService: CollectService) {}

    /**
     * collect/getList：收藏列表。
     * @returns {Promise<Database['collect']>} 收藏列表
     */
    @IpcHandle('getList')
    async getList(): Promise<Database['collect']> {
        return await this.collectService.get();
    }

    /**
     * collect/add：追加一条收藏。
     * @param {AddCollectDto} dto - 收藏路径
     * @returns {Promise<void>}
     */
    @IpcHandle('add')
    async add(@Payload() dto: AddCollectDto): Promise<void> {
        await this.collectService.add(dto.path);
    }

    /**
     * collect/set：整体覆盖收藏列表。
     * @param {CollectItemDto[]} list - 新的收藏列表
     * @returns {Promise<void>}
     */
    @IpcHandle('set')
    async set(@Payload() list: CollectItemDto[]): Promise<void> {
        await this.collectService.set((list ?? []) as Database['collect']);
    }
}
