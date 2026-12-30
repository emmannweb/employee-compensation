import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuthorizationSchema1710000000000 implements MigrationInterface {
  name = 'CreateAuthorizationSchema1710000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE roles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(64) NOT NULL UNIQUE,
        description text NOT NULL DEFAULT '',
        is_active boolean NOT NULL DEFAULT true,
        permissions_version bigint NOT NULL DEFAULT 1 CHECK (permissions_version > 0),
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await queryRunner.query(`
      CREATE TABLE permissions (
        code varchar(120) PRIMARY KEY,
        description text NOT NULL
      )
    `);
    await queryRunner.query(`
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        oidc_issuer varchar(500) NOT NULL,
        oidc_subject varchar(255) NOT NULL,
        email varchar(320),
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
        role_id uuid REFERENCES roles(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT uq_users_oidc_identity UNIQUE (oidc_issuer, oidc_subject)
      )
    `);
    await queryRunner.query('CREATE INDEX idx_users_role_id ON users (role_id)');
    await queryRunner.query(`
      CREATE TABLE role_permissions (
        role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        permission_code varchar(120) NOT NULL REFERENCES permissions(code) ON DELETE RESTRICT,
        PRIMARY KEY (role_id, permission_code)
      )
    `);
    await queryRunner.query('CREATE INDEX idx_role_permissions_permission_code ON role_permissions (permission_code)');
    await queryRunner.query(`
      CREATE TABLE access_audit_log (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        target_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
        role_id uuid REFERENCES roles(id) ON DELETE SET NULL,
        action varchar(80) NOT NULL,
        details jsonb NOT NULL DEFAULT '{}'::jsonb,
        request_id varchar(128),
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await queryRunner.query('CREATE INDEX idx_access_audit_actor_created ON access_audit_log (actor_user_id, created_at)');
    await queryRunner.query('CREATE INDEX idx_access_audit_target_user ON access_audit_log (target_user_id)');
    await queryRunner.query('CREATE INDEX idx_access_audit_role ON access_audit_log (role_id)');
    await queryRunner.query(`
      CREATE TABLE authorization_cache_refresh_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        stale_permissions_version bigint,
        processed_at timestamptz,
        attempt_count integer NOT NULL DEFAULT 0,
        next_attempt_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        lease_owner uuid,
        lease_token uuid,
        lease_until timestamptz,
        last_error text,
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_auth_cache_refresh_due
      ON authorization_cache_refresh_events (next_attempt_at, created_at)
      WHERE processed_at IS NULL
    `);
    await queryRunner.query(`
      CREATE INDEX idx_auth_cache_refresh_lease
      ON authorization_cache_refresh_events (lease_until)
      WHERE processed_at IS NULL AND lease_until IS NOT NULL
    `);

    await queryRunner.query(`
      INSERT INTO permissions (code, description) VALUES
        ('employees:read', 'List and view employee records'),
        ('employees:create', 'Create employee records'),
        ('compensation:update', 'Add or update employee compensation'),
        ('users:read', 'View users and their assigned roles'),
        ('users:manage', 'Provision users, manage status, and assign roles'),
        ('roles:read', 'View roles and their permissions'),
        ('roles:manage', 'Create roles and assign registered permissions')
    `);
    await queryRunner.query(`
      INSERT INTO roles (name, description) VALUES
        ('administrator', 'Manage access and administer the employee compensation API'),
        ('employee_reader', 'Read employee records'),
        ('employee_operator', 'Read and create employee records'),
        ('compensation_manager', 'Read employees and update compensation')
    `);
    await queryRunner.query(`
      INSERT INTO role_permissions (role_id, permission_code)
      SELECT roles.id, permissions.code
      FROM roles CROSS JOIN permissions
      WHERE roles.name = 'administrator'
    `);
    await queryRunner.query(`
      INSERT INTO role_permissions (role_id, permission_code)
      SELECT roles.id, permissions.code
      FROM roles
      CROSS JOIN (VALUES ('employees:read')) AS permissions(code)
      WHERE roles.name = 'employee_reader'
    `);
    await queryRunner.query(`
      INSERT INTO role_permissions (role_id, permission_code)
      SELECT roles.id, permissions.code
      FROM roles
      CROSS JOIN (VALUES ('employees:read'), ('employees:create')) AS permissions(code)
      WHERE roles.name = 'employee_operator'
    `);
    await queryRunner.query(`
      INSERT INTO role_permissions (role_id, permission_code)
      SELECT roles.id, permissions.code
      FROM roles
      CROSS JOIN (VALUES ('employees:read'), ('compensation:update')) AS permissions(code)
      WHERE roles.name = 'compensation_manager'
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE authorization_cache_refresh_events');
    await queryRunner.query('DROP TABLE access_audit_log');
    await queryRunner.query('DROP TABLE role_permissions');
    await queryRunner.query('DROP TABLE users');
    await queryRunner.query('DROP TABLE permissions');
    await queryRunner.query('DROP TABLE roles');
  }
}
