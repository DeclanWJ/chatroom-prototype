import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChatMessageEntity } from '../database/entities/chat-message.entity.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import type { ChatMessage, CreateMessage } from './chat.schema.js';
import { RoomsService } from '../rooms/rooms.service.js';

const HISTORY_LIMIT = 200;

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatMessageEntity)
    private readonly messages: Repository<ChatMessageEntity>,
    private readonly rooms: RoomsService,
  ) {}

  assertRoomMember(roomId: string, user: AuthenticatedUser): Promise<void> {
    return this.rooms.assertMember(roomId, user.id);
  }

  async recent(
    roomId: string,
    user: AuthenticatedUser,
  ): Promise<ChatMessage[]> {
    await this.rooms.assertMember(roomId, user.id);
    const messages = await this.messages.find({
      where: { roomId },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: HISTORY_LIMIT,
    });
    return messages.reverse().map((message) => this.toMessage(message));
  }

  async post(
    roomId: string,
    input: CreateMessage,
    user: AuthenticatedUser,
  ): Promise<{ message: ChatMessage; created: boolean }> {
    await this.rooms.assertMember(roomId, user.id);
    const result = await this.messages
      .createQueryBuilder()
      .insert()
      .into(ChatMessageEntity)
      .values({
        roomId,
        senderUserId: user.id,
        clientMessageId: input.idempotencyKey,
        author: user.username,
        text: input.text,
      })
      .orIgnore()
      .returning('*')
      .execute();
    const stored = await this.messages.findOneBy({
      roomId,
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
      roomId: message.roomId,
      id: message.id,
      author: message.author,
      text: message.text,
      sentAt: message.createdAt.toISOString(),
    };
  }
}
