import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { TypeOrmModule, type TypeOrmModuleOptions } from '@nestjs/typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { InitialChatSchema1770000000000 } from './database/migrations/1770000000000-InitialChatSchema.js';
import { AddUserTokenVersion1790000000000 } from './database/migrations/1790000000000-AddUserTokenVersion.js';
import {
  ChatMessageEntity,
  RoomEntity,
  RoomMembershipEntity,
  UserEntity,
} from './database/entities/index.js';
import { ChatModule } from './chat/chat.module.js';
import { AuthModule } from './auth/auth.module.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AuthenticationModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        accessToken: {
          key: config.getOrThrow<string>('JWT_SECRET'),
          issuer: 'chatroom-prototype',
          audience: 'chatroom-app',
          ttl: '7d',
        },
        refreshToken: false,
      }),
    }),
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
        migrations: [
          InitialChatSchema1770000000000,
          AddUserTokenVersion1790000000000,
        ],
        synchronize: false,
      }),
    }),
    AuthModule,
    RoomsModule,
    ChatModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
