import { ChatService } from './chat.service.js';

describe('ChatService', () => {
  it('keeps posted messages in order', () => {
    const chat = new ChatService();

    const first = chat.post({ author: 'ada', text: 'hello' });
    const second = chat.post({ author: 'grace', text: 'hi' });

    expect(chat.recent()).toEqual([first, second]);
    expect(first.id).not.toBe(second.id);
    expect(first.sentAt).toEqual(expect.any(String));
  });
});
