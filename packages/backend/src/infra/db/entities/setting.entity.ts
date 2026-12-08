import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 账号级设置实体，每个账号一行。
 *
 * `id` 是 SQLite 的自增主键（全局唯一、从 1 开始），`account_id` 唯一，
 * 业务上一律按 `account_id` 定位这一行。
 */
@Entity('setting')
@Index('uq_setting_account', ['accountId'], { unique: true })
export class Setting {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ name: 'account_id', type: 'integer' })
    accountId!: number;

    @Column({ name: 'pixel', type: 'integer', default: 1 })
    pixel!: number;

    @Column({ name: 'preview_type', type: 'integer', default: 1 })
    previewType!: number;

    @Column({ name: 'home_path', type: 'text', default: '' })
    homePath!: string;

    @Column({ name: 'copy_template_id', type: 'integer', default: 0 })
    copyTemplateId!: number;

    @Column({ name: 'copy_workflow_id', type: 'integer', default: 0 })
    copyWorkflowId!: number;

    @Column({ name: 'delete_source_file', type: 'boolean', default: false })
    deleteSourceFile!: boolean;

    @Column({ name: 'ask_delete_source_file', type: 'boolean', default: true })
    askDeleteSourceFile!: boolean;
}
