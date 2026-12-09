import { Controller } from '@nestjs/common';
import { Payload } from '@nestjs/microservices';
import { IpcHandle } from '@doubleshot/nest-electron';
import { type Database } from '@/types/api';
import { AccountService } from './account.service';
import { AccountIdDto, SaveAccountDto, SetCurrentAccountDto } from './dto/account.dto';

/**
 * 账号模块的 IPC 接口（ipcMain.handle）。
 *
 * 频道名为 `account/<方法名>`，渲染进程通过 `request('account/getList')` 调用，
 * `@Payload()` 的 DTO 会经过全局管道做 JSON 还原 + class-validator 校验。
 */
@Controller('account')
export class AccountController {
    constructor(private readonly accountService: AccountService) {}

    /**
     * account/getList：账号列表。
     * @returns {Promise<Database['accounts']>} 账号列表
     */
    @IpcHandle('getList')
    async getList(): Promise<Database['accounts']> {
        return await this.accountService.getList();
    }

    /**
     * account/getItem：账号详情。
     * @param {AccountIdDto} dto - 账号 id
     * @returns {Promise<Database['accounts'][number] | undefined>} 账号信息
     */
    @IpcHandle('getItem')
    async getItem(@Payload() dto: AccountIdDto): Promise<Database['accounts'][number] | undefined> {
        return await this.accountService.getItem(dto.id);
    }

    /**
     * account/getCurrent：当前默认账号。
     * @returns {Promise<Database['accounts'][number]>} 当前账号
     */
    @IpcHandle('getCurrent')
    async getCurrent(): Promise<Database['accounts'][number]> {
        return await this.accountService.getCurrentAccount();
    }

    /**
     * account/setCurrent：切换当前账号。
     * @param {SetCurrentAccountDto} dto - 账号信息
     * @returns {Promise<void>}
     */
    @IpcHandle('setCurrent')
    async setCurrent(@Payload() dto: SetCurrentAccountDto): Promise<void> {
        await this.accountService.setCurrentAccount(dto);
    }

    /**
     * account/save：新增或编辑账号。
     * @param {SaveAccountDto} dto - 账号信息
     * @returns {Promise<void>}
     */
    @IpcHandle('save')
    async save(@Payload() dto: SaveAccountDto): Promise<void> {
        await this.accountService.save(dto);
    }

    /**
     * account/getDefaultAppId：默认账号 ID。
     * @returns {Promise<number>} 默认账号 ID
     */
    @IpcHandle('getDefaultAppId')
    async getDefaultAppId(): Promise<number> {
        return await this.accountService.getDefaultAppId();
    }

    /**
     * account/setDefaultAppId：设置默认账号 ID。
     * @param {AccountIdDto} dto - 账号 id
     * @returns {Promise<void>}
     */
    @IpcHandle('setDefaultAppId')
    async setDefaultAppId(@Payload() dto: AccountIdDto): Promise<void> {
        await this.accountService.setDefaultAppId(dto.id);
    }

    /**
     * account/remove：删除账号。
     * @param {AccountIdDto} dto - 账号 id
     * @returns {Promise<void>}
     */
    @IpcHandle('remove')
    async remove(@Payload() dto: AccountIdDto): Promise<void> {
        await this.accountService.remove(dto.id);
    }
}
