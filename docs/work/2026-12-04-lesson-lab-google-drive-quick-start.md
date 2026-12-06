# Lesson Lab startup guide in Google Drive

Created a native Google Doc in the private My Drive `ChatGPT` folder. The guide covers everyday startup, starting PostgreSQL if it is stopped, saving edits and progress, and shutting down the app. It distinguishes saved workspace data from drafts in the JSON playground.

The routine startup command is `npm run dev` from the `ui_driven_engine` checkout. If the existing local PostgreSQL service is stopped, `brew services start postgresql@17` starts it. The workspace uses the database already configured for this installation.

```mermaid
flowchart TD
    A[Start Lesson Lab] --> B{Local PostgreSQL running}
    B -->|Yes| C[Run npm run dev from the checkout]
    B -->|No| D[Start PostgreSQL 17 with Homebrew]
    D --> C
    C --> E[Open the workspace and sign in]
    E --> F[Save a lesson or progress]
    F --> G[(Local PostgreSQL database)]
    E --> H[Stop the app with Ctrl+C]
    G --> I[Saved records available on next launch]
```

## Verification

- The running app returned HTTP 200. A read-only query confirmed the open lesson exists in the configured PostgreSQL 17.2 database and the workspace migration is present.
- The connected Docs service returned the guide's title, headings, exact Terminal commands, and save and stop instructions after writing. No restart was needed to verify the guide.
- [Google Drive quick-start guide](https://docs.google.com/document/d/1J4oDeBUBdruHjCQ-sMA5vshNQnOCXnoSp47nsW6pt60)
