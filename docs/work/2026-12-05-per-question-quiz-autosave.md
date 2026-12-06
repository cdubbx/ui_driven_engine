# Per-question quiz grading and autosave

Lesson Lab's built-in quiz checks answers individually by default. Authenticated learners' selections and feedback save through workspace progress. Multiple-choice authors can set `grading: "question"` to show native radio buttons, check answers individually, and store a scored attempt as soon as the final answer is checked. The optional `grading: "submit"` mode grades all answers on one submission.

The Free-Space Management Quiz under Operating Systems / Memory / Free-Space Management now uses question-by-question grading. Its seven questions, choices, answer key, explanations, quiz ID, folder, and URL matched the previous revision on readback. The update only changed the lesson definition and its instructions, preserving the saved attempts.

## How it works

The reader saves drafts using its existing progress API. The submission API grades against the saved lesson definition and records a user-scoped snapshot in the table created by `003_quiz_attempts.sql`. A stable submission ID allows safe retries. Resetting a draft and starting another attempt both preserve history. MCP exposes the modes, authoring constraints, and a working sample through its schema and examples tools. See the [lesson authoring guide](../authoring.md#grade-multiple-choice-quizzes-and-save-attempts).

```mermaid
flowchart TD
    A[Choose an answer with a radio button] --> B[Autosave the draft]
    B --> C[Check the answer and show feedback]
    C --> D[Autosave the checked answer]
    D --> E{All questions checked}
    E -->|More questions| A
    E -->|All checked| F[Grade and record the attempt for the signed-in learner]
    F --> G[Show score and retain history]
    G --> H[Start another attempt]
    D --> I[Restore the draft on reload]
```

## Verification

- TypeScript, the production build, the automated test suite with disposable PostgreSQL, and all seven Chrome workflows passed. The browser suite used a copy of the actual lesson to verify keyboard radio selection, a 7/7 score, a 6/7 score, individual feedback, reload, reset, and retry with history intact.
- Queried the live MCP component schema and sample, then validated the lesson and read back its in-place update at revision 4.
- All grading tests ran against a disposable account and database. Live verification used lesson and schema tools, so it added no test attempts to the learner's history.
- Run `npm run typecheck` and `npm test` for local checks. Set `TEST_DATABASE_URL` to an isolated test database before running database integration tests or `npm run test:e2e`.
