import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, type TypeOrmModuleOptions } from '@nestjs/typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { InitialChatSchema1770000000000 } from './database/migrations/1770000000000-InitialChatSchema.js';
import {
  ChatMessageEntity,
  RoomEntity,
  RoomMembershipEntity,
  UserEntity,
} from './database/entities/index.js';
import { ChatModule } from './chat/chat.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): TypeOrmModuleOptions => ({
        type: 'postgres',
        url: config.getOrThrow<string>('DATABASE_URL'),
        entities: [
          UserEntity,
          RoomEntity,
          RoomMembershipEntity,
          ChatMessageEntity,
        ],
        migrations: [InitialChatSchema1770000000000],
        synchronize: false,
      }),
    }),
    ChatModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
