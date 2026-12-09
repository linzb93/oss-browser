import { Controller } from '@nestjs/common';
import { Payload } from '@nestjs/microservices';
import { IpcHandle } from '@doubleshot/nest-electron';
import { type Database } from '@/types/api';
import { SaveSettingDto, SetHomeDto } from './dto/setting.dto';
import { SettingService } from './setting.service';

/**
 * 设置模块的 IPC 接口，频道名为 `setting/<方法名>`。
 */
@Controller('setting')
export class SettingController {
    constructor(private readonly settingService: SettingService) {}

    /**
     * setting/get：当前账号的设置。
     * @returns {Promise<Database['setting']>} 设置信息
     */
    @IpcHandle('get')
    async get(): Promise<Database['setting']> {
        return await this.settingService.get();
    }

    /**
     * setting/save：保存设置。
     * @param {SaveSettingDto} dto - 设置项
     * @returns {Promise<void>}
     */
    @IpcHandle('save')
    async save(@Payload() dto: SaveSettingDto): Promise<void> {
        await this.settingService.set(dto);
    }

    /**
     * setting/setHome：设置默认首页。
     * @param {SetHomeDto} dto - 首页地址
     * @returns {Promise<void>}
     */
    @IpcHandle('setHome')
    async setHome(@Payload() dto: SetHomeDto): Promise<void> {
        await this.settingService.setHome(dto.path);
    }
}
