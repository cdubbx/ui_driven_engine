# Portable Lesson Lab authoring skill

The repository skill now starts from the configured MCP connection or the user's own checkout. It identifies the local repository by the package name in `package.json` and links to the project README for setup. People using a reachable hosted server can author lessons without a local checkout.

```mermaid
flowchart TD
    A[Check the configured MCP connection] --> B{Reachable}
    B -->|Yes| C[Discover the component schema]
    B -->|Local server stopped| D[Locate the user's checkout and start Lesson Lab]
    D --> A
    B -->|Unreachable from a hosted chat| E[Provide an importable draft when the schema is available]
```

Verified the skill metadata, confirmed that the repository marker matches `package.json`, and checked that the skill no longer includes a user-specific filesystem path. This is a documentation change. The Lesson Lab server was not exercised.
