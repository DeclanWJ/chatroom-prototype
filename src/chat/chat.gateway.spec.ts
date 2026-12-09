import { WsException } from '@nestjs/websockets';
import { ChatGateway } from './chat.gateway.js';
import { ChatService } from './chat.service.js';

describe('ChatGateway', () => {
  it('stores a message and broadcasts it', () => {
    const gateway = new ChatGateway(new ChatService());
    const emit = vi.fn();
    gateway.server = { emit } as never;

    const message = gateway.handleMessage({ author: 'ada', text: 'hello' });

    expect(message).toMatchObject({ author: 'ada', text: 'hello' });
    expect(emit).toHaveBeenCalledWith('message', message);
  });

  it('rejects a message without text', () => {
    const gateway = new ChatGateway(new ChatService());

    expect(() => gateway.handleMessage({ author: 'ada', text: '  ' })).toThrow(
      WsException,
    );
  });
});
