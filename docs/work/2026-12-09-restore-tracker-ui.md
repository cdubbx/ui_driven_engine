# Restored the Lesson Lab tracker layout

Three saved Operating Systems pages had revisions that replaced the built-in tracker tiles with plain checkboxes. The local server was also running an older production build without tracker support. I rebuilt and restarted Lesson Lab on port 3000, then restored the last revision with the original tracker components on each page. The checkbox revisions remain available in revision history.

| Page | Restored as | Layout |
| --- | --- | --- |
| Operating Systems reading tracker | Revision 4 | Standalone dark tracker with the Learning progress footer |
| CS 6200 — OSTEP Chapter Mapping and Final Exam Preparation | Revision 7 | Two embedded tracker cards |
| CS 6200 — Final Exam Preparation Tracker | Revision 3 | Three tracker cards and the exam dashboard |

The workspace uses each tracker and item ID to find saved completions. Keeping those IDs preserved the existing records. I carried over the saved Chapter 28 checkbox selection to its original item in the Final Exam Preparation Tracker. The standalone Operating Systems reading tracker still has 8 of 27 chapters completed.

## Why it happened

The process on port 3000 was running `npm start` against a December 4 production build. The tracker was registered in the repository's December 5 workspace commit, and the history of `src/components/registry.ts` shows the registration persisted. Next.js serves compiled files from `.next` in production mode. Starting the server can therefore expose an older component list even when the checkout has newer source code.

The MCP component list and lesson validator both use the running build's component schemas. Before the rebuild, that build could reject the saved tracker type. The next saved revisions then replaced the tracker nodes with checkboxes and generic progress bars. The old build explains the missing component. The saved revisions explain the changed layout. The evidence identifies the process and build, but leaves open who started it and why.

After the rebuild and restart, MCP listed `progressTracker` and validated all three restored definitions. If the component disappears from MCP again, check the server build and run `npm run build` before restarting a production server. `npm run dev` is the source-driven option for local development.

```mermaid
flowchart TD
    A[Compare the three saved pages with their previous revisions] --> B[Find original tracker IDs and saved completions]
    B --> C[Rebuild and restart the local app]
    C --> D[Restore each tracker revision through Lesson Lab]
    D --> E[Carry over the saved Chapter 28 selection]
    E --> F[Verify page definitions and completion counts]
```

## Verification

- The production build passed. Lesson Lab accepted all three restores and the saved definitions match their previous tracker revisions. The original page URLs still apply.
- Both tracker browser tests passed in Chrome against a disposable database. They covered the standalone layout, keyboard controls, mobile rendering, autosave, and progress shared across browser sessions.
- Checked the account's other current pages for the same recent replacement and found no additional pages that had lost tracker components.
- The repair itself was applied to the local server and workspace data. The repository carries these notes and the updated [Lesson Lab authoring skill](../../skills/lesson-lab-author/SKILL.md), which tells agents to check for a stale build and validate the original lesson before rewriting it. The skill also documents the existing quiz grading modes.
