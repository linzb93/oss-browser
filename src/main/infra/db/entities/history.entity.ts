import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 上传历史记录实体。
 *
 * `seq` 是 SQLite 的自增主键，用于稳定的倒序分页；`id` 仍保留给渲染层作为行标识。
 */
@Entity('history')
export class History {
    @PrimaryGeneratedColumn()
    seq!: number;

    @Column({ name: 'account_id', type: 'integer' })
    accountId!: number;

    @Column({ name: 'id', type: 'text' })
    id!: string;

    @Column({ name: 'path', type: 'text', default: '' })
    path!: string;

    @Column({ name: 'create_time', type: 'text', default: '' })
    createTime!: string;
}
