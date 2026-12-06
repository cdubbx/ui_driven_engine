# Lesson Lab skill startup and ChatGPT web

Updated the project copy of `$lesson-lab-author` and its installed Codex copy. The skill now tells local Codex to check the running app when Lesson Lab tools are missing or the connection is refused. If the app is down, it starts `npm run dev` from the existing checkout, waits for readiness and retries MCP discovery. A rejected credential takes the authentication troubleshooting path.

ChatGPT web can help draft content for JSON import. Direct saves require a reachable, authenticated MCP connection with write access. The current app is local to the Mac. A hosted HTTPS endpoint or a supported Secure MCP Tunnel can provide connectivity in an eligible ChatGPT workspace. The setup guide describes both paths. [OpenAI custom MCP documentation](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)

```mermaid
flowchart TD
    A[Request to save a lesson] --> B{Client has reachable MCP tools}
    B -->|Yes| C[Discover schema and validate and save lesson]
    B -->|Local Codex and app stopped| D[Start existing development server]
    D --> E[Wait for readiness and retry MCP discovery]
    E --> B
    B -->|Web chat with loopback only| F[Draft JSON for manual import]
```

The skill validator passed, and the installed file matched the project copy. The existing local workspace returned HTTP 200, so testing left that process running. The startup instructions were checked against the repository's package scripts and setup guide. The hosted connection remains a future setup.
