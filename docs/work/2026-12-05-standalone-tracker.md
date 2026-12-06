# Standalone tracker view

A saved document with a root `progressTracker` opens as a tracker in the workspace. The sidebar offers **New tracker**, and existing trackers use tracker-specific edit and management controls. The workspace derives the item type from the current document root. Existing URLs, JSON definition revisions, and progress records keep their identifiers.

The tracker sits directly in the workspace without the surrounding lesson card. A compact **Learning progress** footer shows completed and total items, the percentage, progress bar, and save status. Tracker clicks save automatically. The ordinary lesson notes and manual progress controls stay on lesson pages. A tracker embedded in a lesson keeps its inline presentation.

```mermaid
flowchart TD
    A[Open a workspace item] --> B{Root is progressTracker}
    B -->|Yes| C[Show standalone tracker and progress footer]
    B -->|No| D[Show lesson reader]
    C --> E[Toggle an item]
    E --> F[Send item update through existing workspace API]
    F -->|Stored| G[Show Progress saved in footer]
    F -->|Failed| H[Restore confirmed state and display error]
```

## Verification

- The existing Operating Systems tracker was recognized as a tracker with its original ID. A read-only database query confirmed 4 of 27 items remained complete.
- TypeScript and the production build passed. All 45 automated tests and five Chrome workflows passed against disposable PostgreSQL. Browser coverage checked the tracker creation flow, footer placement, automatic save confirmation, reload, mobile layout and ordinary lesson controls.
- Inspected the rendered standalone card. The update uses the existing tracker completion table and requires no migration.
