import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserTokenVersion1790000000000 implements MigrationInterface {
  name = 'AddUserTokenVersion1790000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN "token_version" integer NOT NULL DEFAULT 0
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN "token_version"
    `);
  }
}
