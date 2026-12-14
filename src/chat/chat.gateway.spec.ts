import { WsException } from '@nestjs/websockets';
import { ChatGateway } from './chat.gateway.js';
import { ChatService } from './chat.service.js';

describe('ChatGateway', () => {
  const user = { id: 'user-id', username: 'ada' };
  const wsAuth = { authenticateConnection: vi.fn() };

  it('broadcasts a newly stored message', async () => {
    const message = {
      id: 'message-id',
      author: 'ada',
      text: 'hello',
      sentAt: new Date().toISOString(),
    };
    const chat = {
      post: vi.fn(async () => ({ message, created: true })),
    };
    const gateway = new ChatGateway(chat as never, wsAuth as never);
    const emit = vi.fn();
    gateway.server = { emit } as never;

    const created = await gateway.handleMessage(
      {
        text: 'hello',
        idempotencyKey: '019b76ca-7b35-7e7b-8c11-000000000003',
      },
      user,
    );

    expect(created).toEqual(message);
    expect(emit).toHaveBeenCalledWith('message', created);
  });

  it('does not rebroadcast an idempotent retry', async () => {
    const message = {
      id: 'message-id',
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
    gateway.server = { emit } as never;

    await gateway.handleMessage(
      {
        text: 'hello',
        idempotencyKey: '019b76ca-7b35-7e7b-8c11-000000000004',
      },
      user,
    );

    expect(emit).not.toHaveBeenCalled();
  });

  it('rejects a message without text', async () => {
    const gateway = new ChatGateway(
      new ChatService({} as never),
      wsAuth as never,
    );

    await expect(
      gateway.handleMessage(
        {
          text: '  ',
          idempotencyKey: '019b76ca-7b35-7e7b-8c11-000000000005',
        },
        user,
      ),
    ).rejects.toThrow(WsException);
  });

  it('requires an idempotency key', async () => {
    const gateway = new ChatGateway(
      new ChatService({} as never),
      wsAuth as never,
    );

    await expect(
      gateway.handleMessage({ text: 'hello' }, user),
    ).rejects.toThrow(WsException);
  });
});
