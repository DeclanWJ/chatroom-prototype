import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { ChatGateway } from './chat.gateway.js';
import {
  createMessageSchema,
  type ChatMessage,
  type CreateMessage,
} from './chat.schema.js';
import { ChatService } from './chat.service.js';

@Controller('chat')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly gateway: ChatGateway,
  ) {}

  @Get('messages')
  list(): Promise<ChatMessage[]> {
    return this.chat.recent();
  }

  @Post('messages')
  @HttpCode(201)
  create(
    @Body({ schema: createMessageSchema }) body: CreateMessage,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ChatMessage> {
    return this.chat.post(body, user).then(({ message, created }) => {
      if (created) {
        this.gateway.broadcast(message);
      }
      return message;
    });
  }
}
