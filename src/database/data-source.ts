import 'dotenv/config';
import { DataSource } from 'typeorm';
import { InitialChatSchema1770000000000 } from './migrations/1770000000000-InitialChatSchema.js';
import { AddUserTokenVersion1790000000000 } from './migrations/1790000000000-AddUserTokenVersion.js';
import {
  ChatMessageEntity,
  RoomEntity,
  RoomMembershipEntity,
  UserEntity,
} from './entities/index.js';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL must be set to run database migrations');
}

export default new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities: [UserEntity, RoomEntity, RoomMembershipEntity, ChatMessageEntity],
  migrations: [
    InitialChatSchema1770000000000,
    AddUserTokenVersion1790000000000,
  ],
  synchronize: false,
});
