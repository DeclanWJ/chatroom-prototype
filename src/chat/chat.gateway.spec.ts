import { WsException } from '@nestjs/websockets';
import { ChatGateway } from './chat.gateway.js';
import { ChatService } from './chat.service.js';

describe('ChatGateway', () => {
  const user = { id: 'user-id', username: 'ada' };
  const roomId = '00000000-0000-4000-8000-000000000099';
  const wsAuth = { authenticateConnection: vi.fn() };
  const client = { data: { roomId } };

  it('broadcasts a newly stored message', async () => {
    const message = {
      id: 'message-id',
      roomId,
      author: 'ada',
      text: 'hello',
      sentAt: new Date().toISOString(),
    };
    const chat = {
      post: vi.fn(async () => ({ message, created: true })),
    };
    const gateway = new ChatGateway(chat as never, wsAuth as never);
    const emit = vi.fn();
    const to = vi.fn(() => ({ emit }));
    gateway.server = { to } as never;

    const created = await gateway.handleMessage(
      {
        roomId,
        text: 'hello',
        idempotencyKey: '019b76ca-7b35-7e7b-8c11-000000000003',
      },
      client as never,
      user,
    );

    expect(created).toEqual(message);
    expect(chat.post).toHaveBeenCalledWith(
      roomId,
      {
        text: 'hello',
        idempotencyKey: '019b76ca-7b35-7e7b-8c11-000000000003',
      },
      user,
    );
    expect(to).toHaveBeenCalledWith(`room:${roomId}`);
    expect(emit).toHaveBeenCalledWith('message', created);
  });

  it('does not rebroadcast an idempotent retry', async () => {
    const message = {
      id: 'message-id',
      roomId,
      author: 'ada',
      text: 'hello',
      sentAt: new Date().toISOString(),
    };
    const gateway = new ChatGateway(
      {
        post: vi.fn(async () => ({ message, created: false })),
      } as never,
      wsAuth as never,
    );
    const emit = vi.fn();
    gateway.server = { to: vi.fn(() => ({ emit })) } as never;

    await gateway.handleMessage(
      {
        roomId,
        text: 'hello',
        idempotencyKey: '019b76ca-7b35-7e7b-8c11-000000000004',
      },
      client as never,
      user,
    );

    expect(emit).not.toHaveBeenCalled();
  });

  it('rejects a message without text', async () => {
    const gateway = new ChatGateway(
      new ChatService({} as never, { assertMember: vi.fn() } as never),
      wsAuth as never,
    );

    await expect(
      gateway.handleMessage(
        {
          roomId,
          text: '  ',
          idempotencyKey: '019b76ca-7b35-7e7b-8c11-000000000005',
        },
        client as never,
        user,
      ),
    ).rejects.toThrow(WsException);
  });

  it('requires an idempotency key', async () => {
    const gateway = new ChatGateway(
      new ChatService({} as never, { assertMember: vi.fn() } as never),
      wsAuth as never,
    );

    await expect(
      gateway.handleMessage({ roomId, text: 'hello' }, client as never, user),
    ).rejects.toThrow(WsException);
  });

  it('refuses to send messages before joining the room', async () => {
    const gateway = new ChatGateway(
      { post: vi.fn() } as never,
      wsAuth as never,
    );

    await expect(
      gateway.handleMessage(
        {
          roomId,
          text: 'hello',
          idempotencyKey: '019b76ca-7b35-7e7b-8c11-000000000007',
        },
        { data: {} } as never,
        user,
      ),
    ).rejects.toThrow('Join the room before sending messages');
  });
});
