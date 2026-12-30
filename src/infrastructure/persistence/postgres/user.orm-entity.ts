import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('users')
@Index('uq_users_oidc_identity', ['oidcIssuer', 'oidcSubject'], { unique: true })
@Index('idx_users_role_id', ['roleId'])
export class UserOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'oidc_issuer', type: 'varchar', length: 500 })
  oidcIssuer!: string;

  @Column({ name: 'oidc_subject', type: 'varchar', length: 255 })
  oidcSubject!: string;

  @Column({ type: 'varchar', length: 320, nullable: true })
  email!: string | null;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status!: 'active' | 'disabled';

  @Column({ name: 'role_id', type: 'uuid', nullable: true })
  roleId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
