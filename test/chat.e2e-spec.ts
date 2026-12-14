import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { io } from 'socket.io-client';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { RoomEntity } from '../src/database/entities/room.entity.js';
import { UserEntity } from '../src/database/entities/user.entity.js';
import type { ChatMessage } from '../src/chat/chat.schema.js';
import type { RoomSummary } from '../src/rooms/rooms.schema.js';

type RoomHistory = { roomId: string; messages: ChatMessage[] };

describe('Chat (e2e)', () => {
  let app: INestApplication<App>;
  let createdUserIds: string[] = [];
  let createdRoomIds: string[] = [];

  beforeEach(async () => {
    createdUserIds = [];
    createdRoomIds = [];

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    try {
      const dataSource = app.get(DataSource);
      if (createdRoomIds.length > 0) {
        await dataSource.getRepository(RoomEntity).delete(createdRoomIds);
      }
      if (createdUserIds.length > 0) {
        await dataSource.getRepository(UserEntity).delete(createdUserIds);
      }
    } finally {
      await app.close();
    }
  });

  async function register(
    username = `member${randomUUID().replace(/-/g, '').slice(0, 12)}`,
  ) {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ username, password: 'correct-horse-battery' })
      .expect(201);
    createdUserIds.push(response.body.user.id);
    return { ...response.body, username };
  }

  async function createRoom(token: string, name = `room-${randomUUID()}`) {
    const response = await request(app.getHttpServer())
      .post('/rooms')
      .set('Authorization', `Bearer ${token}`)
      .send({ name })
      .expect(201);
    const room = response.body as RoomSummary;
    createdRoomIds.push(room.id);
    return room;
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
    await request(app.getHttpServer()).get('/rooms').expect(401);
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

  it('lists open rooms and joins members before revealing room history', async () => {
    const creator = await register();
    const generalRooms = await request(app.getHttpServer())
      .get('/rooms')
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .expect(200);
    expect(generalRooms.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: 'general', isMember: false }),
      ]),
    );

    const room = await createRoom(creator.accessToken, 'Design chat');
    expect(room).toMatchObject({
      name: 'Design chat',
      memberCount: 1,
      isMember: true,
    });

    const joiningUser = await register();
    await request(app.getHttpServer())
      .get(`/rooms/${room.id}/messages`)
      .set('Authorization', `Bearer ${joiningUser.accessToken}`)
      .expect(403);

    const availableRooms = await request(app.getHttpServer())
      .get('/rooms')
      .set('Authorization', `Bearer ${joiningUser.accessToken}`)
      .expect(200);
    expect(availableRooms.body).toContainEqual(
      expect.objectContaining({ id: room.id, isMember: false }),
    );

    await request(app.getHttpServer())
      .post(`/rooms/${room.id}/join`)
      .set('Authorization', `Bearer ${joiningUser.accessToken}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          id: room.id,
          isMember: true,
          memberCount: 2,
        });
      });

    const repeatedJoin = await request(app.getHttpServer())
      .post(`/rooms/${room.id}/join`)
      .set('Authorization', `Bearer ${joiningUser.accessToken}`)
      .expect(200);
    expect(repeatedJoin.body.memberCount).toBe(2);

    await request(app.getHttpServer())
      .get(`/rooms/${room.id}/messages`)
      .set('Authorization', `Bearer ${joiningUser.accessToken}`)
      .expect(200);
  });

  it('persists room messages idempotently with per-room history', async () => {
    const registered = await register();
    const room = await createRoom(registered.accessToken);
    const otherRoom = await createRoom(registered.accessToken);
    const idempotencyKey = randomUUID();

    const created = await request(app.getHttpServer())
      .post(`/rooms/${room.id}/messages`)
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
      .post(`/rooms/${room.id}/messages`)
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({ text: 'hello room', idempotencyKey })
      .expect(201);
    expect(retry.body.id).toBe(created.body.id);

    const listed = await request(app.getHttpServer())
      .get(`/rooms/${room.id}/messages`)
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .expect(200);
    expect(listed.body).toContainEqual(created.body);

    const otherRoomMessages = await request(app.getHttpServer())
      .get(`/rooms/${otherRoom.id}/messages`)
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .expect(200);
    expect(otherRoomMessages.body).toEqual([]);

    await request(app.getHttpServer())
      .post(`/rooms/${otherRoom.id}/messages`)
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({ text: '', idempotencyKey: randomUUID() })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/rooms/${otherRoom.id}/messages`)
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({ text: 'same key, different room', idempotencyKey })
      .expect(201);
  });

  it('joins authorized socket rooms and broadcasts only room messages', async () => {
    const registered = await register();
    const room = await createRoom(registered.accessToken);
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const client = io(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      auth: { token: registered.accessToken },
    });

    try {
      await new Promise<void>((resolve, reject) => {
        client.once('connect', () => resolve());
        client.once('connect_error', reject);
      });
      const history = await new Promise<RoomHistory>((resolve, reject) => {
        client
          .timeout(3000)
          .emit(
            'joinRoom',
            { roomId: room.id },
            (error: Error | null, result?: RoomHistory) => {
              if (error || !result) {
                reject(error ?? new Error('room history was not returned'));
                return;
              }
              resolve(result);
            },
          );
      });
      expect(history).toMatchObject({ roomId: room.id, messages: [] });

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
        .post(`/rooms/${room.id}/messages`)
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
