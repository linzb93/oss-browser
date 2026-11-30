import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * 复制模板实体，`id` 在账号内自增。
 */
@Entity('template')
export class Template {
    @PrimaryColumn({ name: 'account_id', type: 'integer' })
    accountId!: number;

    @PrimaryColumn({ name: 'id', type: 'integer' })
    id!: number;

    @Column({ name: 'name', type: 'text', default: '' })
    name!: string;

    @Column({ name: 'content', type: 'text', default: '' })
    content!: string;

    @Column({ name: 'position', type: 'integer', default: 0 })
    position!: number;
}
