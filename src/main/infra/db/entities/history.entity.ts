import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 上传历史记录实体。
 *
 * `id` 是 SQLite 的自增主键（全局唯一、从 1 开始），用于稳定的倒序分页与行标识。
 */
@Entity('history')
@Index('idx_history_account_id', ['accountId', 'id'])
@Index('idx_history_account_path', ['accountId', 'path'])
export class History {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ name: 'account_id', type: 'integer' })
    accountId!: number;

    @Column({ name: 'path', type: 'text', default: '' })
    path!: string;

    @Column({ name: 'create_time', type: 'text', default: '' })
    createTime!: string;
}
