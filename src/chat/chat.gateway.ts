import {
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { CurrentUser, WsAuthenticator } from '@nestjs/authentication';
import type { Server, Socket } from 'socket.io';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { createMessageSchema, type ChatMessage } from './chat.schema.js';
import { ChatService } from './chat.service.js';

@WebSocketGateway({
  cors: { origin: true },
  transports: ['websocket'],
})
export class ChatGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly chat: ChatService,
    private readonly wsAuth: WsAuthenticator,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const result = await this.wsAuth.authenticateConnection(client, undefined, {
      required: true,
    });
    if (!this.isAuthenticatedUser(result?.user)) {
      client.disconnect(true);
      return;
    }
    client.data.user = result.user;
    client.emit('history', await this.chat.recent());
  }

  @SubscribeMessage('message')
  async handleMessage(
    @MessageBody() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ChatMessage> {
    const parsed = createMessageSchema.safeParse(body);
    if (!parsed.success) {
      throw new WsException('Message needs text and a UUID idempotency key');
    }
    const { message, created } = await this.chat.post(parsed.data, user);
    if (created) {
      this.broadcast(message);
    }
    return message;
  }

  broadcast(message: ChatMessage): void {
    this.server?.emit('message', message);
  }

  private isAuthenticatedUser(user: unknown): user is AuthenticatedUser {
    return (
      typeof user === 'object' &&
      user !== null &&
      'id' in user &&
      typeof user.id === 'string' &&
      'username' in user &&
      typeof user.username === 'string'
    );
  }
}
