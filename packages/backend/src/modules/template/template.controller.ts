import { Controller } from '@nestjs/common';
import { Payload } from '@nestjs/microservices';
import { IpcHandle } from '@doubleshot/nest-electron';
import { type Database } from '@/types/api';
import { AddTemplateDto, CopyTemplateDto, EditTemplateDto, TemplateIdDto } from './dto/template.dto';
import { TemplateService } from './template.service';

/**
 * 模板模块的 IPC 接口，频道名为 `template/<方法名>`。
 */
@Controller('template')
export class TemplateController {
    constructor(private readonly templateService: TemplateService) {}

    /**
     * template/getDetail：模板详情。
     * @param {TemplateIdDto} dto - 模板 id
     * @returns {Promise<Database['templates'][number] | null>} 模板详情
     */
    @IpcHandle('getDetail')
    async getDetail(@Payload() dto: TemplateIdDto): Promise<Database['templates'][number] | null> {
        return await this.templateService.getDetail(dto.id);
    }

    /**
     * template/getList：模板列表（不含内容）。
     * @returns {Promise<Omit<Database['templates'][number], 'content'>[]>} 模板列表
     */
    @IpcHandle('getList')
    async getList(): Promise<Omit<Database['templates'][number], 'content'>[]> {
        return await this.templateService.getList();
    }

    /**
     * template/add：新增模板。
     * @param {AddTemplateDto} dto - 模板名称与内容
     * @returns {Promise<void>}
     */
    @IpcHandle('add')
    async add(@Payload() dto: AddTemplateDto): Promise<void> {
        await this.templateService.add(dto);
    }

    /**
     * template/edit：编辑模板。
     * @param {EditTemplateDto} dto - 模板信息
     * @returns {Promise<void>}
     */
    @IpcHandle('edit')
    async edit(@Payload() dto: EditTemplateDto): Promise<void> {
        await this.templateService.edit(dto);
    }

    /**
     * template/remove：删除模板。
     * @param {TemplateIdDto} dto - 模板 id
     * @returns {Promise<void>}
     */
    @IpcHandle('remove')
    async remove(@Payload() dto: TemplateIdDto): Promise<void> {
        await this.templateService.remove(dto);
    }

    /**
     * template/copy：把模板内容（替换宽高与地址后）写入剪贴板。
     * @param {CopyTemplateDto} dto - 图片元数据
     * @returns {Promise<void>}
     */
    @IpcHandle('copy')
    async copy(@Payload() dto: CopyTemplateDto): Promise<void> {
        await this.templateService.copy(dto);
    }
}
