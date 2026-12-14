import {
  ConnectedSocket,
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
import {
  joinRoomSchema,
  socketMessageSchema,
  type ChatMessage,
} from './chat.schema.js';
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
  }

  @SubscribeMessage('joinRoom')
  async joinRoom(
    @MessageBody() body: unknown,
    @ConnectedSocket() client: Socket,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ roomId: string; messages: ChatMessage[] }> {
    const parsed = joinRoomSchema.safeParse(body);
    if (!parsed.success) {
      throw new WsException('A valid room ID is required');
    }

    const { roomId } = parsed.data;
    await this.chat.assertRoomMember(roomId, user);

    const previousRoomId = client.data.roomId;
    if (typeof previousRoomId === 'string' && previousRoomId !== roomId) {
      await client.leave(this.channel(previousRoomId));
    }
    await client.join(this.channel(roomId));
    client.data.roomId = roomId;

    return { roomId, messages: await this.chat.recent(roomId, user) };
  }

  @SubscribeMessage('leaveRoom')
  async leaveRoom(@ConnectedSocket() client: Socket): Promise<void> {
    const roomId = client.data.roomId;
    if (typeof roomId === 'string') {
      await client.leave(this.channel(roomId));
      delete client.data.roomId;
    }
  }

  @SubscribeMessage('message')
  async handleMessage(
    @MessageBody() body: unknown,
    @ConnectedSocket() client: Socket,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ChatMessage> {
    const parsed = socketMessageSchema.safeParse(body);
    if (!parsed.success) {
      throw new WsException(
        'Message needs a room ID, text, and UUID idempotency key',
      );
    }
    if (client.data.roomId !== parsed.data.roomId) {
      throw new WsException('Join the room before sending messages');
    }

    const { roomId, ...input } = parsed.data;
    const { message, created } = await this.chat.post(roomId, input, user);
    if (created) {
      this.broadcast(roomId, message);
    }
    return message;
  }

  broadcast(roomId: string, message: ChatMessage): void {
    this.server?.to(this.channel(roomId)).emit('message', message);
  }

  private channel(roomId: string): string {
    return `room:${roomId}`;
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
