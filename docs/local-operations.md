# Local workspace operations

## MCP connection

Open the workspace, sign in and choose **Account settings**. Create an MCP credential with `read` for discovery and retrieval, and `write` to create or update lessons. The optional `delete` scope enables separate destructive tools that also require the exact current resource name or title and, for lessons, the current version. Review the destructive request before the agent calls one.

Set `LESSON_LAB_MCP_TOKEN` in the environment that launches your MCP client. Copy the token at creation time. The server stores only a hash and checks the credential on every HTTP request. Revocation and expiry take effect on the next request. The browser session is a separate credential.

For Codex, use this entry in the MCP client configuration:

```toml
[mcp_servers.lesson_lab]
url = "http://localhost:3000/api/mcp"
bearer_token_env_var = "LESSON_LAB_MCP_TOKEN"
```

The bearer-token fields match the [Codex MCP reference](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

A compatible Streamable HTTP client uses the same URL and an `Authorization: Bearer <credential>` header. The local endpoint is stateless and responds to POST with JSON. Keep the app bound to loopback in local use. Configure HTTPS and the matching `APP_ORIGIN` before serving it over a network.

The endpoint uses the stateless transport documented in the [MCP TypeScript SDK server guide](https://ts.sdk.modelcontextprotocol.io/server).

### Author lessons from Codex

The [`lesson-lab-author` skill](../skills/lesson-lab-author/SKILL.md) uses the configured MCP connection to discover components, resolve the requested folder, validate the lesson JSON, and verify the saved lesson. With the skill installed and the `lesson_lab` MCP server connected, try:

> Use $lesson-lab-author to create an interactive lesson on base-and-bounds address translation. Include sliders and three practice questions, and save it under Operating Systems / Memory Management.

In local Codex, the skill checks whether Lesson Lab is available. If the local server is down, it starts `npm run dev` in the existing checkout and retries discovery once the server is ready. If tools still fail to appear, start a new local Codex chat while Lesson Lab is running.

### Author lessons from ChatGPT web

An eligible ChatGPT workspace can install the skill separately. Saving requires a connected custom MCP server with write access. A ChatGPT web chat cannot directly connect to `localhost` on your Mac. For the current local-only setup, you can ask ChatGPT to draft lesson JSON and import it into Lesson Lab. Direct saving can be configured later through a hosted HTTPS MCP endpoint or a supported Secure MCP Tunnel. [ChatGPT Skills](https://help.openai.com/en/articles/20001066-skills-in-chatgpt) · [Custom MCP connections](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)

## Backup and restore

The example uses the local Compose PostgreSQL service. Stop writes or take a backup while the app is running using PostgreSQL’s consistent snapshot. Keep backups in restricted storage, since they contain users, password hashes, credential hashes, lessons and progress.

```sh
docker compose exec -T postgres pg_dump -U lesson_lab -Fc lesson_lab > workspace.backup
docker compose exec -T postgres createdb -U lesson_lab lesson_lab_restored
docker compose exec -T postgres pg_restore -U lesson_lab --exit-on-error --single-transaction -d lesson_lab_restored < workspace.backup
```

Point `DATABASE_URL` at the restored database, run `npm run db:migrate` and restart the app. Sign in and verify a lesson’s folder, revision and progress before switching to the restored copy. For a locally installed PostgreSQL server use its `pg_dump`, `createdb` and `pg_restore` commands with connection parameters for that server.

## Data behavior

- Folder deletion requires a matching name and an empty folder. Lesson deletion requires its current title and version and cascades to its revisions and progress.
- Updates and restores create new revisions. A restore restores title, description and content, keeping the lesson’s current folder. Moves also create a revision and advance the version.
- Notes, completion, assessment answers, grades and saved interaction values are separate from the lesson. The renderer restores compatible bindings, skips incompatible values and carries forward keyed assessment records while their question signature matches. Progress is for individual learning and is written by the signed-in browser. Concurrent browser tabs can replace each other’s progress saves.
- Search matches names, lesson titles and descriptions. The folder tree loads the first 200 lessons and can request more.
- The database connection and password hashes stay on the server. The local starter uses password accounts, expiring sessions, per-query ownership and opaque bearer credentials. Network deployment needs additional operational controls such as TLS termination, password recovery and request throttling.
