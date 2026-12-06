# Persistent workspace implementation plan

The existing Next.js application has a v1 Zod document validator, a React component registry, a restricted expression interpreter, isolated Zustand sessions, seven JSON examples and an in-memory playground. It has no server routes, database, authentication or saved state. Keep the playground at the existing root route. Add a protected workspace at `/workspace` around the same validator, renderer and examples.

## Integration

- Use Node.js route handlers, PostgreSQL and a shared TypeScript service. Store lesson metadata, revision number, ownership and references relationally. Store documents, revision snapshots and independent learning progress as JSONB.
- Derive identity from an expiring browser session cookie or a scoped MCP bearer credential. Scope service queries by owner and use owner-aware foreign keys for hierarchy and lesson references.
- Serialize folder changes per account and reject cycles and nonempty folder deletion. Require an expected lesson version for changes. Write content updates and their revision snapshots in one transaction.
- Serve stateless Streamable HTTP MCP through Next.js. Tools call the same authenticated services as the workspace routes. Generate discovery schemas from the shared component contracts and document validator. Keep browser-only renderers out of server route imports.
- Restore compatible document bindings and assessment state separately from the original document. Explicit component IDs identify saved component interactions. Keep the playground sessions ephemeral.
- Carry the existing color palette into a two-column workspace with a folder tree, breadcrumbs and a lesson reader. Use the attached image as a layout reference.

## Phases and acceptance

1. **Persistence and authentication.** Apply a fresh migration, register and sign in locally, persist validated v1 lessons and verify ownership across accounts.
2. **Learning workspace.** Manage nested folders and lessons, search and navigate, import JSON and render saved content through the original renderer. Reject cycles and require confirmation for deletion.
3. **MCP integration.** Authenticate scoped credentials, exercise discovery and create or update an interactive lesson through real protocol calls.
4. **Learning experience.** Save progress, notes and grades, restore compatible state, and list or restore previous lesson versions.
5. **Reliability.** Verify concurrent updates, restart persistence, end-to-end rendering and local startup, backup and recovery instructions.
