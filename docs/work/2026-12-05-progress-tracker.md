# JSON-driven progress tracker

The new `progressTracker` component renders a reusable checklist card. Its JSON defines the title, optional description and footer, named groups, item labels and descriptions, visible counters, theme, and whether completed items can be unchecked. The renderer derives totals and the rounded percentage from current item states. Keyboard and pointer activation update the card immediately. A failed save restores the last confirmed state and displays the error.

The [Operating Systems example](../../src/examples/os_reading_tracker.json) uses the five groups and all 27 chapters from the supplied reference. It appears in the JSON playground and under **New lesson → Start from**. The example uses dark styling. A fresh saved copy begins at zero. Checking chapters 13 and 14 produces the reference's 2 of 27 and 7 percent.

## Architecture and migration

The existing component registry and Zod validator share the tracker schema with MCP discovery. In the v1 envelope, a stable tracker `id` sits next to `type` and all tracker properties live under `props`. Tracker IDs are unique in a lesson. Group IDs and item IDs are unique within a tracker. The direct-tree and literal-property rules let the browser and server identify the same items without evaluating lesson UI state.

Migration `002_progress_tracker.sql` adds rows keyed by authenticated user, lesson, component ID and item ID. A composite foreign key enforces workspace ownership and removes completion rows when a lesson is deleted. Unchecking an item clears its completion timestamp. Repeating a completion write preserves the timestamp. Definition revisions can rename or move an item and retain its state when both stable IDs stay the same. Removed IDs are omitted from current MCP summaries and can recover their previous state if restored. Resetting lesson progress clears tracker rows too.

```mermaid
flowchart TD
    A[Toggle a tracker tile] --> B[Render optimistic completion]
    B --> C[Session-authenticated item update]
    C --> D{Owns lesson and item is in current definition}
    D -->|Yes| E[(Upsert completion and timestamp in PostgreSQL)]
    D -->|No| F[Restore previous UI state and show error]
    E --> G[Restore on reopen or a sign-in on another device]
    E --> H[Read authorized progress through MCP]
    H --> I[Plan study from incomplete items]
```

## API contracts

- `POST /api/workspace/open-lesson` includes `trackerProgress` alongside existing lesson progress. The browser session determines the account.
- `POST /api/workspace/set-tracker-item` takes `{id, expectedVersion, componentId, itemId, completed}` and returns `{componentId, itemId, completed, completedAt}`. Unknown or inaccessible resources return 404, stale revisions return 409, and a disallowed uncompletion returns 422.
- MCP uses `get_component_schema`, `get_component_examples`, `validate_lesson`, `create_lesson` and versioned `update_lesson` for definitions. `get_lesson_tracker_progress({id, componentId?})` requires read scope and returns current groups, item status and timestamps. Agents can use incomplete items to draft a study plan. Completion mutations use the workspace's browser-session endpoint.

## Verification and use

- Applied the additive migration to the configured local database. A second invocation confirmed the schema was current.
- Ran 45 Vitest tests with disposable PostgreSQL, including account isolation, revision retention, restart persistence, source integrity, duplicate IDs, empty groups and counters.
- The production build, TypeScript check and all four Chrome workflows passed. The tracker test covered MCP creation and revision, keyboard activation, clearing a completion, mobile layout at 375 px, reload and progress across two separately signed-in browser contexts. The dark tracker passed its scoped axe check. I inspected the rendered example with two chapters checked.
- The running local MCP server returned the new tracker schema after migration.
- Validated the authoring skill and confirmed the installed copy matches the repository.

To repeat verification, set `TEST_DATABASE_URL` to a disposable PostgreSQL database. Run `DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate`, followed by `npm test`, `npm run build` and `npm run test:e2e`. For the local workspace, run `npm run db:migrate` after updating and `npm run dev` if the app is stopped. Separate physical devices need access to the same running service and account. Progress appears on their next open or refresh.
