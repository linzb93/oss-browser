import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { type DataSource, type Repository } from 'typeorm';
import { defaultSetting } from '../setting/defaults';
import { Setting } from '../setting/setting.entity';
import { Template } from './template.entity';

/**
 * 复制模板的访问层。
 */
@Injectable()
export class TemplateRepository {
    constructor(
        @InjectDataSource() private readonly dataSource: DataSource,
        @InjectRepository(Template) private readonly repository: Repository<Template>,
    ) {}

    /**
     * 某个账号的模板列表（只取 id 与名称，不读 content）。
     * @param {number} accountId - 账号 ID
     * @returns {Promise<Template[]>} 模板行列表
     */
    async findList(accountId: number): Promise<Template[]> {
        return await this.repository.find({
            where: { accountId },
            order: { position: 'ASC', id: 'ASC' },
            select: { id: true, name: true },
        });
    }

    /**
     * 按 id 查询模板详情。
     * @param {number} accountId - 账号 ID
     * @param {number} id - 模板 ID
     * @returns {Promise<Template | null>} 模板行，未找到返回 null
     */
    async findDetail(accountId: number, id: number): Promise<Template | null> {
        return await this.repository.findOneBy({ accountId, id });
    }

    /**
     * 新增模板。
     *
     * 账号下第一条模板会成为默认的「复制样式」模板，写进 setting.copyTemplateId；
     * 这一步必须在同一个事务里完成，否则会在事务内部再开一个事务。
     * @param {number} accountId - 账号 ID
     * @param {{ name: string; content: string }} data - 模板名称与内容
     * @returns {Promise<Template>} 新建的模板行
     */
    async create(accountId: number, data: { name: string; content: string }): Promise<Template> {
        return await this.dataSource.transaction(async (manager) => {
            const templateRepo = manager.getRepository(Template);
            const lastPosition = await templateRepo.findOne({
                where: { accountId },
                order: { position: 'DESC' },
            });
            const count = await templateRepo.count({ where: { accountId } });

            const created = await templateRepo.save(
                templateRepo.create({
                    accountId,
                    name: data.name,
                    content: data.content,
                    position: (lastPosition?.position ?? -1) + 1,
                }),
            );

            if (count === 0) {
                const settingRepo = manager.getRepository(Setting);
                const setting = await settingRepo.findOneBy({ accountId });
                await settingRepo.save({
                    ...defaultSetting,
                    ...(setting ?? {}),
                    accountId,
                    copyTemplateId: created.id,
                });
            }

            return created;
        });
    }

    /**
     * 修改模板内容。
     * @param {number} accountId - 账号 ID
     * @param {number} id - 模板 ID
     * @param {{ name?: string; content?: string }} data - 要更新的字段
     * @returns {Promise<void>}
     */
    async update(accountId: number, id: number, data: { name?: string; content?: string }): Promise<void> {
        await this.repository.update({ accountId, id }, data);
    }

    /**
     * 删除模板。
     * @param {number} accountId - 账号 ID
     * @param {number} id - 模板 ID
     * @returns {Promise<void>}
     */
    async remove(accountId: number, id: number): Promise<void> {
        await this.repository.delete({ accountId, id });
    }
}
