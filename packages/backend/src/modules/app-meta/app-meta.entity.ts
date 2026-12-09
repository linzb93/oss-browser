import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * 全局键值配置，目前只存 `defaultAppId`。
 */
@Entity('app_meta')
export class AppMeta {
    @PrimaryColumn({ name: 'key', type: 'text' })
    key!: string;

    @Column({ name: 'value', type: 'text', default: '' })
    value!: string;
}
