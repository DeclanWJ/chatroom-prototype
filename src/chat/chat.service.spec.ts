import { ChatService } from './chat.service.js';

describe('ChatService', () => {
  const user = { id: 'user-id', username: 'ada' };
  const roomId = 'room-id';

  function createChat() {
    const stored: Array<Record<string, unknown>> = [];
    let values: Record<string, unknown> = {};
    const queryBuilder = {
      insert: vi.fn(() => queryBuilder),
      into: vi.fn(() => queryBuilder),
      values: vi.fn((value: Record<string, unknown>) => {
        values = value;
        return queryBuilder;
      }),
      orIgnore: vi.fn(() => queryBuilder),
      returning: vi.fn(() => queryBuilder),
      execute: vi.fn(async () => {
        const duplicate = stored.some(
          (message) =>
            message.roomId === values.roomId &&
            message.clientMessageId === values.clientMessageId,
        );
        if (duplicate) {
          return { raw: [] };
        }
        stored.push({
          ...values,
          id: 'stored-message-id',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        });
        return { raw: [stored[stored.length - 1]] };
      }),
    };
    const repository = {
      createQueryBuilder: vi.fn(() => queryBuilder),
      findOneBy: vi.fn(
        async (criteria: Record<string, unknown>) =>
          (stored.find(
            (message) =>
              message.roomId === criteria.roomId &&
              message.clientMessageId === criteria.clientMessageId,
          ) as never) ?? null,
      ),
      find: vi.fn(async () => []),
    };
    const rooms = { assertMember: vi.fn(async () => undefined) };
    return {
      chat: new ChatService(repository as never, rooms as never),
      queryBuilder,
    };
  }

  it('returns the original persisted message when a create is retried', async () => {
    const { chat, queryBuilder } = createChat();
    const input = {
      text: 'hello',
      idempotencyKey: '019b76ca-7b35-7e7b-8c11-000000000001',
    };

    const first = await chat.post(roomId, input, user);
    const retry = await chat.post(roomId, input, user);

    expect(first.created).toBe(true);
    expect(retry.created).toBe(false);
    expect(retry.message).toEqual(first.message);
    expect(queryBuilder.execute).toHaveBeenCalledTimes(2);
  });

  it('rejects reusing an idempotency key for different content', async () => {
    const { chat } = createChat();
    const idempotencyKey = '019b76ca-7b35-7e7b-8c11-000000000002';

    await chat.post(roomId, { text: 'hello', idempotencyKey }, user);

    await expect(
      chat.post(roomId, { text: 'changed', idempotencyKey }, user),
    ).rejects.toThrow('already used for a different message');
  });

  it('rejects reusing a room key from another account', async () => {
    const { chat } = createChat();
    const idempotencyKey = '019b76ca-7b35-7e7b-8c11-000000000006';

    await chat.post(roomId, { text: 'hello', idempotencyKey }, user);

    await expect(
      chat.post(
        roomId,
        { text: 'hello', idempotencyKey },
        {
          id: 'another-user',
          username: 'grace',
        },
      ),
    ).rejects.toThrow('already used for a different message');
  });
});
