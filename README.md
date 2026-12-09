# Chatroom prototype

NestJS API on port 3000, Expo React Native app in `mobile/`. Messages are kept in memory. HTTP `GET` and `POST /chat/messages` share that list with a Socket.IO gateway on the same port.

## API

```bash
npx npm@11 install
npm run start:dev
```

The server listens on `0.0.0.0:3000`.

- `GET /chat/messages` returns the room history
- `POST /chat/messages` with `{ "author", "text" }` adds a message and broadcasts it
- Socket.IO event `message` does the same; a new connection receives `history`

The distro `npm` 9 on this machine fails to install the lockfile. `npx npm@11 install` uses a current npm.

## Mobile

```bash
cd mobile
npx npm@11 install
npm start
```

`npm run web` opens the app in a browser. Point a device at the API with `EXPO_PUBLIC_API_URL` (see `mobile/.env.example`). Android emulator traffic to the host uses `http://10.0.2.2:3000` when that variable is unset.

## Tests

```bash
npm test
npm run test:e2e
```
