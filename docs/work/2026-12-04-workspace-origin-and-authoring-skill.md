# Local workspace sign-up and lesson authoring skill

## Sign-up fix

The running development app listened on `127.0.0.1:3000` while `APP_ORIGIN` was `http://localhost:3000`. An unauthenticated workspace request reproduced the reported 403 at the numeric URL. The request to localhost reached the authentication check and returned 401. The earlier tests used the same name for the browser address and configured origin, which missed this mismatch.

The server now trusts both loopback names for local HTTP on the configured port. Hosted and HTTPS origins still require an exact match. MCP links use `APP_ORIGIN`, and browser sign-in cookies stay scoped to their hostname. The setup guide explains which URL to use for MCP links.

## Agent authoring skill

`$lesson-lab-author` guides an agent through live schema discovery, finding or creating the requested folder, authoring and validating JSON, saving through MCP, and reading back the lesson before reporting its link. The skill is stored in the project and installed in the user’s Codex skills directory. A configured Lesson Lab MCP connection with read/write access is required to save in a real workspace.

```mermaid
flowchart TD
    B[Local browser sign-up] --> O{Configured origin or local HTTP alias}
    O -->|Rejected| X[HTTP 403]
    O -->|Accepted| A[Workspace registration]
    U[User asks to save a lesson] --> S[Lesson Lab authoring skill]
    S --> M[Discover schema and resolve folder over MCP]
    M --> J[Draft lesson JSON]
    J --> V{Validate lesson JSON}
    V -->|Fix errors| J
    V -->|Valid| D[Save to the authenticated workspace]
    D --> R[Read saved lesson and return its link]
```

## Verification

- The running app on port 3000 accepted both local URLs after the change. Unauthenticated requests reached the sign-in check and returned 401 on each URL.
- A fresh production build and TypeScript check succeeded. All 38 automated tests passed using a disposable PostgreSQL instance.
- All three Chrome workflows passed. They covered numeric-loopback sign-up with localhost configured, denial for a different site or local port, and authenticated MCP schema discovery, validation, lesson creation, read-back and browser rendering.
- The Skill Creator validator passed. The installed skill matched the project copy byte for byte.
- MCP testing used a fixture account and temporary credentials. The browser tests used the official SDK client. The user’s own MCP credentials and account were outside the test.
