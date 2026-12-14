import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { io } from 'socket.io-client';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { ChatMessage } from '../src/chat/chat.schema.js';

describe('Chat (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('persists a message and treats retries idempotently', async () => {
    const idempotencyKey = randomUUID();

    const created = await request(app.getHttpServer())
      .post('/chat/messages')
      .send({ author: 'ada', text: 'hello room', idempotencyKey })
      .expect(201);

    expect(created.body).toMatchObject({
      author: 'ada',
      text: 'hello room',
    });

    const retry = await request(app.getHttpServer())
      .post('/chat/messages')
      .send({ author: 'ada', text: 'hello room', idempotencyKey })
      .expect(201);

    expect(retry.body.id).toBe(created.body.id);

    const listed = await request(app.getHttpServer())
      .get('/chat/messages')
      .expect(200);

    expect(listed.body).toContainEqual(created.body);
  });

  it('rejects a message with no text', () => {
    return request(app.getHttpServer())
      .post('/chat/messages')
      .send({ author: 'ada', text: '' })
      .expect(400);
  });

  it('pushes a posted message over the socket', async () => {
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const client = io(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
    });

    try {
      await new Promise<void>((resolve, reject) => {
        client.once('connect', () => resolve());
        client.once('connect_error', reject);
      });

      const received = new Promise<ChatMessage>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('timed out waiting for message')),
          3000,
        );
        client.on('message', (message: ChatMessage) => {
          clearTimeout(timer);
          resolve(message);
        });
      });

      await request(app.getHttpServer())
        .post('/chat/messages')
        .send({
          author: 'ada',
          text: 'from http',
          idempotencyKey: randomUUID(),
        })
        .expect(201);

      await expect(received).resolves.toMatchObject({
        author: 'ada',
        text: 'from http',
      });
    } finally {
      client.close();
    }
  });
});
