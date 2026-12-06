# Lesson Lab and persistent learning workspace

## Outcome

Lesson Lab now has a JSON playground at `/` and a private learning workspace at `/workspace`. The playground includes seven standalone lessons and reuses the same v1 renderer as saved content. In the address translation lesson, moving any of the three controls recalculates the physical address and memory marker, or shows a protection exception when the virtual address reaches the exclusive bound.

The workspace adds password accounts, a navigable folder tree, search, recent lessons, JSON import/export, revisions, and separate notes and progress. PostgreSQL stores lesson content and revisions as JSONB and enforces ownership on folder and lesson relationships. The browser and MCP endpoint use the same workspace services. Agents can discover the schema, inspect folders, validate a source document, save it and return a link the user can open.

## Runtime flow

```mermaid
flowchart TD
    P[Playground JSON editor] --> V[Versioned document validator]
    B[Workspace browser] --> S[Expiring browser session]
    M[MCP client] --> C[Scoped bearer credential]
    S --> A{Authenticated and authorized}
    C --> A
    A -->|Denied| X[Return an error]
    A -->|Allowed| W[Shared workspace services]
    W -->|Create or update lesson| V
    V -->|Invalid source| X
    V -->|Valid workspace write| D[(PostgreSQL)]
    V -->|Valid playground or saved document| R[Recursive renderer and document state]
    W -->|Read saved lesson and progress| D
    D -->|Revalidate stored lesson JSON| V
    D -->|Restore compatible progress| R
    R -->|Workspace interactions and notes| W
```

The registry dispatches validated components to React, while a bounded interpreter computes derived values and applies declarative action batches. The playground keeps the last valid preview during invalid edits. The workspace validates JSON again at persistence time. Its production build uses Webpack because the managed environment denied Turbopack’s worker socket.

## Renderer and production build

TypeScript and the production build succeeded. All 34 automated tests passed, including six PostgreSQL integration cases. All seven examples passed schema validation and rendered without runtime errors. The suite also covers registry parity, nested definitions, address translation, invalid edits, isolated sessions, markup and expression safety, and keyboard navigation.

## PostgreSQL and recovery

The integration cases applied the migration, authenticated users, denied cross-account operations, rejected cycles, detected concurrent updates, restored revisions, revoked credentials and retrieved a persisted lesson in a fresh application process. A native PostgreSQL 17 restart preserved the saved lesson and notes. A custom-format dump restored both into a fresh database. The Compose definition passed `docker compose config --quiet`. Database verification used a temporary native PostgreSQL instance.

## Chrome workflows

The browser tests cover authenticated MCP schema discovery and lesson creation, live address translation, credential revocation, progress restored after reload, JSON import, grading retained after a metadata revision, history restore, search and a narrow viewport. Both workflows passed. A live axe scan found a skipped heading level in the shared card renderer. After correcting the heading, the browser scan reported zero automated violations on the saved address translation lesson. The MCP workflow used the official SDK client. The Codex configuration example was checked against the [Codex MCP reference](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

## Decisions and links

- [Original architecture and phase plan](../architecture.md)
- [Persistent workspace architecture](../workspace-architecture.md)
- [JSON schema and AI authoring guide](../authoring.md)
- [Local setup, MCP and backup procedures](../../README.md)
- [Private repository phase issues](https://github.com/cdubbx/ui_driven_engine/issues)

The implementation uses local PostgreSQL and user-scoped MCP credentials. A content restore retains the lesson’s current folder. Stable component IDs, compatible state and stable ancestor paths allow progress to carry across revisions. Simultaneous tabs can replace one another’s progress saves. The private repository contains the twelve phase issues. The implementation is in the local workspace. The Mermaid source was reviewed for valid node references.
