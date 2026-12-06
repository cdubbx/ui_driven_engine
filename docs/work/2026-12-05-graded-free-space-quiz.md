# Graded Free-Space Management Quiz

Lesson Lab's built-in `quiz` now supports `grading: "submit"`. The quiz shows native radio groups and keeps **Grade quiz** visible. The button becomes available when every question has a selected answer. Each submission shows the score, rounded percentage, selected answer, correct answer, and explanation. **Reset answers** clears the draft. **Start new attempt** opens a blank set of answers and retains the submitted history.

I updated **Operating Systems / Memory / Free-Space Management / Free-Space Management Quiz** in place from revision 2 to revision 3. The lesson ID, URL, folder, seven prompts, all choices, answer key, and explanations matched the original on readback. The legacy progress bindings were retained. The live lesson had zero submitted attempts before the update and still had zero after testing.

## Persistence and reuse

Migration `003_quiz_attempts.sql` creates a separate submitted-attempt table. The workspace session identifies the user. The submission endpoint checks ownership and lesson version, reads the authored answer key, and stores a snapshot of the feedback. Retrying the same submission ID returns the existing attempt. This makes history independent of draft resets and keeps feedback available after lesson edits. Existing quizzes continue using per-question grading by default. See the [authoring guide](../authoring.md#grade-multiple-choice-quizzes-and-save-attempts) for the JSON shape.

```mermaid
flowchart TD
    A[Select one answer per question] --> B{Every question answered}
    B -->|Yes| C[Submit quiz]
    B -->|Pending answers| A
    C --> D[Validate session and grade against the saved definition]
    D --> E[(Save an attempt and feedback)]
    E --> F[Show score and per-question feedback]
    F --> G[Start a new draft and retain history]
    E --> H[Restore history on reopen]
```

## Verification

- The production build, TypeScript check, 46 automated tests and six Chrome workflows passed. Integration tests checked ownership, invalid submissions, repeated submission IDs and preservation after reset.
- Chrome tested a copy of the actual seven-question lesson with a disposable account and database. It verified keyboard selection, reset, a 7/7 result, retry, a 6/7 result with the selected and correct answers plus explanation, and history after reload.
- Applied the migration to the local workspace and verified the updated lesson through MCP. No test attempts were added to the live lesson.
