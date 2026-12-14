# Chatroom prototype

NestJS API on port 3000 with an Expo React Native app in `mobile/`. The API
persists messages and the initial room/account schema in PostgreSQL using
TypeORM migrations. The current chat API still uses a client-provided author
name and a single `general` room; authentication and room authorization are
planned next, so do not expose this prototype publicly.

## Database and API

Create a PostgreSQL database, then set `DATABASE_URL` (see `.env.example`).
The API loads local environment values from `.env`.

```bash
npx npm@11 install
npm run migration:run
npm run start:dev
```

Migrations are explicit and schema synchronization is disabled. Run a new
migration before starting the API when the schema changes.

- `GET /chat/messages` returns up to the latest 200 messages in chronological
  order.
- `POST /chat/messages` accepts `{ "author", "text", "idempotencyKey" }`.
  Generate a UUID `idempotencyKey` once per logical message and reuse it for
  every retry. A repeated key with the same payload returns the original
  message; using it for different content conflicts. The key is currently
  unique within the room.
- Socket.IO event `message` accepts the same payload; new messages are
  persisted before being broadcast. A retry is acknowledged but not rebroadcast.
- A new socket connection receives `history`.

The initial migration creates users, rooms, room memberships, and messages,
enforces one membership per `(room_id, user_id)`, and seeds the `general` room.
Message history is currently capped; opaque cursor pagination using
`(created_at, id)` is planned before history grows beyond this prototype.

The distro `npm` 9 on this machine fails to install the lockfile.
`npx npm@11 install` uses a current npm.

## Mobile

```bash
cd mobile
npx npm@11 install
npm start
```

`npm run web` opens the app in a browser. Point a device at the API with
`EXPO_PUBLIC_API_URL` (see `mobile/.env.example`). Android emulator traffic to
the host uses `http://10.0.2.2:3000` when that variable is unset.

## Tests

```bash
npm test
npm run test:e2e
```

Unit tests do not require PostgreSQL. E2E tests use the configured PostgreSQL
database and require migrations to have run first.
