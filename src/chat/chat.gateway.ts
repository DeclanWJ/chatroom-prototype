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

  handleConnection(client: Socket): void {
    client.emit('history', this.chat.recent());
  }

  @SubscribeMessage('message')
  handleMessage(@MessageBody() body: unknown): ChatMessage {
    const parsed = createMessageSchema.safeParse(body);
    if (!parsed.success) {
      throw new WsException('Message needs an author and text');
    }
    const message = this.chat.post(parsed.data);
    this.broadcast(message);
    return message;
  }

  broadcast(message: ChatMessage): void {
    this.server?.emit('message', message);
  }
}
