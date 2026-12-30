import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropAuthorizationCacheRefreshEvents1720000000000 implements MigrationInterface {
  name = 'DropAuthorizationCacheRefreshEvents1720000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS authorization_cache_refresh_events');
  }

  async down(): Promise<void> {
    // The authorization cache refresh table is removed by this migration.
  }
}
