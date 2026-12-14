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

  async function register(
    username = `member${randomUUID().replace(/-/g, '').slice(0, 12)}`,
  ) {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ username, password: 'correct-horse-battery' })
      .expect(201);
    return { ...response.body, username };
  }

  it('registers and signs in users without returning password hashes', async () => {
    const registered = await register(
      `Member${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    );

    expect(registered.user.username).toBe(registered.username.toLowerCase());
    expect(registered).not.toHaveProperty('user.passwordHash');
    expect(registered.accessToken).toEqual(expect.any(String));

    const profile = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .expect(200);
    expect(profile.body).toEqual(registered.user);

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        username: registered.username.toUpperCase(),
        password: 'correct-horse-battery',
      })
      .expect(200);
    expect(login.body.user).toEqual(registered.user);
  });

  it('requires authentication and invalidates tokens on sign-out', async () => {
    await request(app.getHttpServer()).get('/chat/messages').expect(401);
    const registered = await register();

    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .expect(401);
  });

  it('persists authenticated messages idempotently using the account identity', async () => {
    const registered = await register();
    const idempotencyKey = randomUUID();

    const created = await request(app.getHttpServer())
      .post('/chat/messages')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({
        author: 'forged-author',
        text: 'hello room',
        idempotencyKey,
      })
      .expect(201);

    expect(created.body).toMatchObject({
      author: registered.user.username,
      text: 'hello room',
    });

    const retry = await request(app.getHttpServer())
      .post('/chat/messages')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({ text: 'hello room', idempotencyKey })
      .expect(201);
    expect(retry.body.id).toBe(created.body.id);

    const listed = await request(app.getHttpServer())
      .get('/chat/messages')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .expect(200);
    expect(listed.body).toContainEqual(created.body);

    await request(app.getHttpServer())
      .post('/chat/messages')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({ text: '', idempotencyKey: randomUUID() })
      .expect(400);
  });

  it('pushes authenticated posts over the socket', async () => {
    const registered = await register();
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const client = io(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      auth: { token: registered.accessToken },
    });

    try {
      const history = new Promise<ChatMessage[]>((resolve) => {
        client.once('history', resolve);
      });
      await new Promise<void>((resolve, reject) => {
        client.once('connect', () => resolve());
        client.once('connect_error', reject);
      });
      await expect(history).resolves.toEqual(expect.any(Array));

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
        .set('Authorization', `Bearer ${registered.accessToken}`)
        .send({ text: 'from http', idempotencyKey: randomUUID() })
        .expect(201);

      await expect(received).resolves.toMatchObject({
        author: registered.user.username,
        text: 'from http',
      });
    } finally {
      client.close();
    }
  });
});
