import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialChatSchema1770000000000 implements MigrationInterface {
  name = 'InitialChatSchema1770000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "room_member_role" AS ENUM ('owner', 'admin', 'member')
    `);
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "username" varchar(32) NOT NULL UNIQUE,
        "password_hash" varchar(255) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "rooms" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "slug" varchar(80) NOT NULL UNIQUE,
        "name" varchar(100) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "room_memberships" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "room_id" uuid NOT NULL REFERENCES "rooms"("id") ON DELETE CASCADE,
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "role" "room_member_role" NOT NULL DEFAULT 'member',
        "joined_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_room_memberships_room_user" UNIQUE ("room_id", "user_id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "messages" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "room_id" uuid NOT NULL REFERENCES "rooms"("id") ON DELETE CASCADE,
        "sender_user_id" uuid NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "client_message_id" uuid NOT NULL,
        "author" varchar(40) NOT NULL,
        "text" varchar(500) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_messages_room_client_message"
          UNIQUE ("room_id", "client_message_id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "ix_messages_room_created_id"
      ON "messages" ("room_id", "created_at", "id")
    `);
    await queryRunner.query(`
      INSERT INTO "rooms" ("id", "slug", "name")
      VALUES ('00000000-0000-4000-8000-000000000001', 'general', 'General')
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "ix_messages_room_created_id"`);
    await queryRunner.query(`DROP TABLE "messages"`);
    await queryRunner.query(`DROP TABLE "room_memberships"`);
    await queryRunner.query(`DROP TABLE "rooms"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "room_member_role"`);
  }
}
