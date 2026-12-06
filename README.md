# Lesson Lab

Lesson Lab renders interactive lessons from versioned JSON. The playground at `/` previews and validates documents. The Learning Workspace at `/workspace` stores private lessons, a folder hierarchy, revisions and learning progress. An authenticated AI client can work with the same workspace through `/api/mcp`.

## Run locally

Use Node.js 22.13 or later, npm, and PostgreSQL 17. You can run PostgreSQL through Docker Compose or use a local PostgreSQL server and an existing database.

```sh
npm ci
cp .env.example .env
docker compose up -d --wait postgres
npm run db:migrate
npm run dev
```

Open [the playground](http://localhost:3000) or [the workspace](http://localhost:3000/workspace). Create an account, add a folder, and use **New lesson** to start from an example, paste JSON, or import a file. Set `APP_ORIGIN` in `.env` to your preferred browser URL origin. Local HTTP accepts both `localhost` and `127.0.0.1` on the configured port. Use the configured URL when opening MCP lesson links so you stay on the hostname where you signed in. When using your own PostgreSQL instance, set `DATABASE_URL` and skip the Compose command. The Compose database credentials are local defaults.

Run `npm run build` and `npm start -- --hostname 127.0.0.1` for a production-mode local run. Stop Next.js with Ctrl+C and stop PostgreSQL with `docker compose down`. Compose keeps the database in the `learning_db` named volume.

When updating an existing database after a schema change, run `npm run db:migrate` from the checkout. The tracker migration adds a separate completion table for saved lessons.

## Verify

```sh
npm test
npm run typecheck
npm run build
```

Assign `TEST_DATABASE_URL` to a disposable PostgreSQL database for integration and browser tests. The browser suite assumes its schema has been migrated and uses port 3100 for the application.

```sh
export TEST_DATABASE_URL='postgresql://user:password@127.0.0.1:5432/lesson_test'
DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate
npm run test:integration
npx playwright install chromium
npm run test:e2e
```

Set `CHROME_EXECUTABLE` to use an already-installed Chromium or Chrome executable. Test fixtures use isolated accounts. The browser suite creates a fixture account and lesson in the disposable database.

## Documentation

- [Version 1 JSON and AI authoring guide](docs/authoring.md)
- [Renderer architecture and implementation phases](docs/architecture.md)
- [Persistent workspace architecture](docs/workspace-architecture.md)
- [MCP connection, backup and restore](docs/local-operations.md)
