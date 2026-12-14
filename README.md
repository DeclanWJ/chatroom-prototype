# Chatroom prototype

NestJS API on port 3000 with an Expo React Native app in `mobile/`. The API
persists messages, accounts, and the initial room schema in PostgreSQL using
TypeORM migrations. Users sign in with a username and password; authenticated
identity is used for chat messages and Socket.IO connections. The prototype
includes a room directory with open rooms: signed-in users can create a room,
browse all rooms, and join any room. Membership is still required to read or
send messages, and the prototype is not ready to expose publicly.

## Database and API

Create a PostgreSQL database, then set `DATABASE_URL` and a random
`JWT_SECRET` (see `.env.example`). Generate the secret with
`openssl rand -base64 32`. The API loads local environment values from `.env`.

```bash
npx npm@11 install
npm run migration:run
npm run start:dev
```

Migrations are explicit and schema synchronization is disabled. Run a new
migration before starting the API when the schema changes.

- `POST /auth/register` and `POST /auth/login` accept a username and password.
  Usernames are case-insensitive; new passwords must be 12 to 128 characters.
  Responses include the public user profile and a seven-day access token.
  The app uses access tokens only, so users sign in again after they expire.
- `GET /auth/me` returns the authenticated user. `POST /auth/logout` revokes
  all of that user's outstanding access tokens.
- `GET /rooms` lists rooms with membership and member-count details.
- `POST /rooms` accepts `{ "name" }`; the creator is made an owner/member.
  `POST /rooms/:roomId/join` joins an open room; repeated joins are safe.
- `GET /rooms/:roomId/messages` returns up to the latest 200 messages, and
  `POST /rooms/:roomId/messages` accepts `{ "text", "idempotencyKey" }`.
  Both require authentication and room membership. The server sets each
  message author from the account, not the request body. Generate a UUID
  `idempotencyKey` once per logical message and reuse it for every retry. A
  repeated key with the same user and text returns the original message;
  using it for different content conflicts.
- Socket.IO connections provide the access token as
  `auth: { token: "<accessToken>" }`. Emit `joinRoom` with `{ "roomId" }` to
  join an authorized room and receive its recent history; emit `leaveRoom` to
  leave. The `message` event accepts `{ "roomId", "text", "idempotencyKey" }`;
  messages are persisted before they are broadcast to members of that room.

The initial migration creates users, rooms, room memberships, and messages,
enforces one membership per `(room_id, user_id)`, and seeds the `general` room.
Room visibility and joining are centralized in the rooms feature so a future
private-room policy can be added without changing message persistence.
The authentication migration adds a token version used to revoke tokens on
sign-out. Passwords are hashed with scrypt; plaintext passwords are never
stored. Access tokens are stored in Expo SecureStore on iOS/Android and
browser local storage on web. Web storage is accessible to page JavaScript,
so keep this prototype on trusted origins.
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
the host uses `http://10.0.2.2:3000` when that variable is unset. The app
supports account creation, sign-in, and sign-out; it persists access tokens,
not passwords.

## Tests

```bash
npm test
npm run test:e2e
```

Unit tests do not require PostgreSQL. E2E tests use the configured PostgreSQL
database and require migrations to have run first.
