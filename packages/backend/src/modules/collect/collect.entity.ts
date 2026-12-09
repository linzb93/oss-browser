import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 收藏项实体。
 *
 * `id` 是 SQLite 的自增主键（全局唯一、从 1 开始），`account_id` 只作为归属账号；
 * `position` 保留列表中的顺序。
 */
@Entity('collect')
@Index('idx_collect_account_position', ['accountId', 'position'])
export class CollectItem {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ name: 'account_id', type: 'integer' })
    accountId!: number;

    @Column({ name: 'name', type: 'text', default: '' })
    name!: string;

    @Column({ name: 'path', type: 'text', default: '' })
    path!: string;

    @Column({ name: 'position', type: 'integer', default: 0 })
    position!: number;
}
