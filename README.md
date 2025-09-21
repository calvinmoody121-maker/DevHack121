# Tinder-like prototype

Minimal prototype using Node + Express and a static front-end. Data is stored in `data/profiles.json`.

Run locally (macOS / zsh):

```zsh
cd /Users/calvin/Downloads/AppForHack
npm install
npm start
# open http://localhost:3000
```

Run tests:

```zsh
npm test
```

The project now uses an embedded SQLite DB (`data/app.db`). Tests create a fresh DB copy by removing `data/app.db` before running.

CI

This repo includes a GitHub Actions workflow (`.github/workflows/nodejs.yml`) that runs `npm ci` and `npm test` on pushes and pull requests to `main`/`master`.

Messaging API

- POST `/api/messages` { fromId, toId, text } — store a message between matched users.
- GET `/api/messages/:a/:b` — list messages between users `a` and `b`.

UI

- Use the "Matches" tab in the web UI to view your matches and open a small chat UI to exchange messages.

Node version

This project targets Node 18 LTS for native module compatibility (see `.nvmrc`). If you use `nvm`:

```zsh
nvm use
```

Or explicitly:

```zsh
nvm install 18
nvm use 18
```

Optional: Redis-backed rate limiter

- The server uses `rate-limiter-flexible` and will use a Redis backend if you provide `REDIS_URL` in the environment. This protects the app under load. Example (Linux/macOS):

```zsh
export REDIS_URL=redis://localhost:6379
npm start
```

If you don't have Redis, the server falls back to an in-memory limiter.

Notes
- This is a small demo for local experimentation only. It uses a simple JSON file as the datastore and keeps no auth.


E2E (Playwright)

1. Install Playwright browsers and dependencies:

	npm run e2e:install

2. Run the E2E tests (server will be started automatically by Playwright if not running):

	npm run e2e
