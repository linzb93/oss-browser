import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * 账号级设置实体，每个账号一行。
 */
@Entity('setting')
export class Setting {
    @PrimaryColumn({ name: 'account_id', type: 'integer' })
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
