# Chatroom prototype

NestJS API on port 3000 with an Expo React Native app in `mobile/`. The API
persists messages, accounts, and the initial room schema in PostgreSQL using
TypeORM migrations. Users sign in with a username and password; authenticated
identity is used for chat messages and Socket.IO connections. The prototype
still has a single `general` room and is not ready to expose publicly.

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

- `GET /chat/messages` returns up to the latest 200 messages in chronological
  order. It requires `Authorization: Bearer <accessToken>`.
- `POST /auth/register` and `POST /auth/login` accept a username and password.
  Usernames are case-insensitive; new passwords must be 12 to 128 characters.
  Responses include the public user profile and a seven-day access token.
  The app uses access tokens only, so users sign in again after they expire.
- `GET /auth/me` returns the authenticated user. `POST /auth/logout` revokes
  all of that user's outstanding access tokens.
- `POST /chat/messages` accepts `{ "text", "idempotencyKey" }` and requires
  the bearer token. The server sets the author from the account, not the
  request body. Generate a UUID `idempotencyKey` once per logical message and
  reuse it for every retry. A repeated key with the same user and text returns
  the original message; using it for different content conflicts.
- Socket.IO connections provide the access token as
  `auth: { token: "<accessToken>" }`. The `message` event accepts the same
  text/idempotency payload; messages are persisted before they are broadcast.
  New connections receive `history`.

The initial migration creates users, rooms, room memberships, and messages,
enforces one membership per `(room_id, user_id)`, and seeds the `general` room.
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
