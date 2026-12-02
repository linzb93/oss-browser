import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 复制模板实体。
 *
 * `id` 是 SQLite 的自增主键（全局唯一、从 1 开始），`account_id` 只作为归属账号；
 * `position` 保留列表中的顺序。
 */
@Entity('template')
@Index('idx_template_account_position', ['accountId', 'position'])
export class Template {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ name: 'account_id', type: 'integer' })
    accountId!: number;

    @Column({ name: 'name', type: 'text', default: '' })
    name!: string;

    @Column({ name: 'content', type: 'text', default: '' })
    content!: string;

    @Column({ name: 'position', type: 'integer', default: 0 })
    position!: number;
}
