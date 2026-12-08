import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 账号实体。
 *
 * 注意：主进程使用 esbuild 构建，它不会生成 `emitDecoratorMetadata`，
 * 因此每个 `@Column` 都必须显式写 `type`，不能依赖反射推断。
 */
@Entity('account')
export class Account {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ name: 'platform', type: 'integer', nullable: true })
    platform!: number | null;

    @Column({ name: 'name', type: 'text', nullable: true })
    name!: string | null;

    @Column({ name: 'domain', type: 'text', default: '' })
    domain!: string;

    @Column({ name: 'region', type: 'text', default: '' })
    region!: string;

    @Column({ name: 'access_key_id', type: 'text', default: '' })
    accessKeyId!: string;

    @Column({ name: 'access_key_secret', type: 'text', default: '' })
    accessKeySecret!: string;

    @Column({ name: 'bucket', type: 'text', default: '' })
    bucket!: string;
}
