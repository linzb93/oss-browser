import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * 收藏项实体。
 *
 * 使用 `(account_id, id)` 复合主键，`position` 保留旧 JSON 数组中的顺序。
 */
@Entity('collect')
export class CollectItem {
    @PrimaryColumn({ name: 'account_id', type: 'integer' })
    accountId!: number;

    @PrimaryColumn({ name: 'id', type: 'text' })
    id!: string;

    @Column({ name: 'name', type: 'text', default: '' })
    name!: string;

    @Column({ name: 'path', type: 'text', default: '' })
    path!: string;

    @Column({ name: 'position', type: 'integer', default: 0 })
    position!: number;
}
