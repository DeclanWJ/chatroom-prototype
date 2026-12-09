import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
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
  list(): ChatMessage[] {
    return this.chat.recent();
  }

  @Post('messages')
  @HttpCode(201)
  create(
    @Body({ schema: createMessageSchema }) body: CreateMessage,
  ): ChatMessage {
    const message = this.chat.post(body);
    this.gateway.broadcast(message);
    return message;
  }
}
