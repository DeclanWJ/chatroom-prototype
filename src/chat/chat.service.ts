import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { ChatMessage, CreateMessage } from './chat.schema.js';

const HISTORY_LIMIT = 200;

@Injectable()
export class ChatService {
  private readonly messages: ChatMessage[] = [];

  recent(): ChatMessage[] {
    return [...this.messages];
  }

  post(input: CreateMessage): ChatMessage {
    const message: ChatMessage = {
      id: randomUUID(),
      author: input.author,
      text: input.text,
      sentAt: new Date().toISOString(),
    };
    this.messages.push(message);
    if (this.messages.length > HISTORY_LIMIT) {
      this.messages.shift();
    }
    return message;
  }
}
