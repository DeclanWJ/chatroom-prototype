import {
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { createMessageSchema, type ChatMessage } from './chat.schema.js';
import { ChatService } from './chat.service.js';

@WebSocketGateway({
  cors: { origin: true },
  transports: ['websocket'],
})
export class ChatGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  constructor(private readonly chat: ChatService) {}

  async handleConnection(client: Socket): Promise<void> {
    client.emit('history', await this.chat.recent());
  }

  @SubscribeMessage('message')
  async handleMessage(@MessageBody() body: unknown): Promise<ChatMessage> {
    const parsed = createMessageSchema.safeParse(body);
    if (!parsed.success) {
      throw new WsException(
        'Message needs an author, text, and UUID idempotency key',
      );
    }
    const { message, created } = await this.chat.post(parsed.data);
    if (created) {
      this.broadcast(message);
    }
    return message;
  }

  broadcast(message: ChatMessage): void {
    this.server?.emit('message', message);
  }
}
