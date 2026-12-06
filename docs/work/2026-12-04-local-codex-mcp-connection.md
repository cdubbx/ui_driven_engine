# Local Codex connection to Lesson Lab

## Setup

The local Codex user configuration now has a `lesson_lab` Streamable HTTP entry for `http://localhost:3000/api/mcp`. The entry uses Codex’s header helper to retrieve a dedicated credential from macOS Keychain and supply it to the local Lesson Lab server. The credential text is kept out of the configuration and project files.

In the signed-in workspace, the user approved creation and storage of a credential named **Codex on this Mac**. It allows reading and writing lessons and expires after 30 days. Keychain Access saved it under the service `dev.lesson-lab.mcp.codex` and account `lesson_lab`.

```mermaid
flowchart TD
    A[Local Codex and lesson authoring skill] --> B[Lesson Lab MCP entry]
    B --> C[Keychain-backed header helper]
    C --> D{Keychain permits this lookup}
    D -->|Permission required| E[macOS can request approval]
    D -->|Allowed| F[Authenticated local MCP request]
    F --> G[Discover tools and read lesson schema]
```

## Verification

Codex recognized the server entry and Streamable HTTP transport. The operating system confirmed the saved Keychain service and account. The first lookup timed out. The next check authenticated with the configured header helper, discovered 21 tools and read the version 1 lesson schema. A fresh process independently read the Keychain item and authenticated again. The user reported that they did not click **Always Allow**. Both successful checks were read-only.
