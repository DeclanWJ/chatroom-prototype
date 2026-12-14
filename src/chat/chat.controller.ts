import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { ChatGateway } from './chat.gateway.js';
import {
  createMessageSchema,
  type ChatMessage,
  type CreateMessage,
} from './chat.schema.js';
import { ChatService } from './chat.service.js';

@Controller('rooms/:roomId/messages')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly gateway: ChatGateway,
  ) {}

  @Get()
  list(
    @Param('roomId', { schema: z.uuid() }) roomId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ChatMessage[]> {
    return this.chat.recent(roomId, user);
  }

  @Post()
  @HttpCode(201)
  create(
    @Param('roomId', { schema: z.uuid() }) roomId: string,
    @Body({ schema: createMessageSchema }) body: CreateMessage,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ChatMessage> {
    return this.chat.post(roomId, body, user).then(({ message, created }) => {
      if (created) {
        this.gateway.broadcast(roomId, message);
      }
      return message;
    });
  }
}
