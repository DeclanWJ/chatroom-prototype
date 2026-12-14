import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DEFAULT_ROOM_ID } from './chat.constants.js';
import { ChatMessageEntity } from '../database/entities/chat-message.entity.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import type { ChatMessage, CreateMessage } from './chat.schema.js';

const HISTORY_LIMIT = 200;

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatMessageEntity)
    private readonly messages: Repository<ChatMessageEntity>,
  ) {}

  async recent(): Promise<ChatMessage[]> {
    const messages = await this.messages.find({
      where: { roomId: DEFAULT_ROOM_ID },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: HISTORY_LIMIT,
    });
    return messages.reverse().map((message) => this.toMessage(message));
  }

  async post(
    input: CreateMessage,
    user: AuthenticatedUser,
  ): Promise<{ message: ChatMessage; created: boolean }> {
    const result = await this.messages
      .createQueryBuilder()
      .insert()
      .into(ChatMessageEntity)
      .values({
        roomId: DEFAULT_ROOM_ID,
        senderUserId: user.id,
        clientMessageId: input.idempotencyKey,
        author: user.username,
        text: input.text,
      })
      .orIgnore()
      .returning('*')
      .execute();
    const stored = await this.messages.findOneBy({
      roomId: DEFAULT_ROOM_ID,
      clientMessageId: input.idempotencyKey,
    });

    if (!stored) {
      throw new InternalServerErrorException(
        'The message could not be read after persistence',
      );
    }

    if (stored.senderUserId !== user.id || stored.text !== input.text) {
      throw new ConflictException(
        'The idempotency key was already used for a different message',
      );
    }

    return {
      message: this.toMessage(stored),
      created: result.raw.length > 0,
    };
  }

  private toMessage(message: ChatMessageEntity): ChatMessage {
    return {
      id: message.id,
      author: message.author,
      text: message.text,
      sentAt: message.createdAt.toISOString(),
    };
  }
}
