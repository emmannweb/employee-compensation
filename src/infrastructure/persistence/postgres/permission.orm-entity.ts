import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('permissions')
export class PermissionOrmEntity {
  @PrimaryColumn({ type: 'varchar', length: 120 })
  code!: string;

  @Column({ type: 'text' })
  description!: string;
}
