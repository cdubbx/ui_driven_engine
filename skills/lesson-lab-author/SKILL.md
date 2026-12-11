---
name: lesson-lab-author
description: Author and save a new interactive JSON lesson in the user's Lesson Lab workspace through its authenticated MCP server. Use when the user asks to add or save a lesson there. Also use for updating a lesson tracker or planning study from saved tracker progress. For drafting alone, return the requested draft without saving it.
---

# Author a Lesson Lab lesson

Work through the configured Lesson Lab MCP server, usually named `lesson_lab`. The user's request to save a lesson establishes the write intent for that lesson and the requested destination. Use the account already authenticated by the connection. A credential with `read` and `write` scopes is sufficient.

## Check that Lesson Lab is available

- **Local server.** If MCP is missing or its loopback endpoint refuses the connection, check whether Lesson Lab is running. Use the user's existing checkout wherever it was cloned. Start with the current project and identify the repository root by its `package.json` with `"name": "lesson-lab"`. If the checkout is elsewhere, ask for its location. If there is no checkout, use the [Lesson Lab repository and its README](https://github.com/cdubbx/ui_driven_engine) for setup if the user has access. From the repository root, run `npm run dev` if the server is stopped. Reuse the project's database configuration and wait for the configured endpoint to respond (port 3000 by default). Retry MCP discovery. If the client still omits the tools, reopen the client or start a fresh chat with the server running.
- **Hosted server or hosted chat.** Use the configured reachable Lesson Lab MCP endpoint with the scopes required for the task. A local checkout is optional when this connection works. If the chat cannot reach the server, provide an importable draft when you have the schema and explain that saving requires a reachable authenticated endpoint.
- **Authentication failure.** A reachable server returning 401 or 403 calls for checking the credential, scopes, and configured connection. Keep credentials out of chat and project files.
- **Expected component missing.** If MCP omits a component that the checkout registers, or a saved lesson fails with `Unknown component`, compare the MCP endpoint with the running build before editing the lesson. `npm start` serves the compiled output from the last build. For a stale local production build, run `npm run build` and restart the same local server, or use `npm run dev`. Recheck `list_supported_components` and validate the original lesson. If the server is external or cannot be restarted, report the version mismatch and leave the saved lesson intact.

## Author and save

1. **Discover the contract.** Call `get_ui_schema` and `list_supported_components`. For the components the lesson will use, call `get_component_schema` and consult `get_component_examples` when the property shape is unclear. Inspect these results before choosing a control, expression, or diagram.
2. **Resolve the destination.** Use `get_folder_tree` to match every segment of the requested path. If the user gives no folder preference, save at the workspace root with `folderId: null`. Create only missing folders on the requested path with `create_folder({name, parentId})`, starting at the highest missing segment. After a sibling-name conflict, refresh the tree and use the matching folder. Use `list_lessons` in the destination or `search_lessons` to check the title if a duplicate is plausible. Never overwrite an existing lesson as part of adding a new one.
3. **Author the lesson.** Produce a complete versioned JSON document with `metadata` and `root`. Use the requested audience, learning objectives and assessment count. Make controls affect a visible value, explanation, diagram or chart. Use a stable component `id` for each assessment or stateful widget so the workspace can restore progress. Use only expressions and component types supported by discovery. Keep the document declarative.
4. **Validate and save.** Serialize the whole document to a JSON string. Pass `{source}` to `validate_lesson` and fix returned errors before saving. Call `create_lesson({title, description, folderId, source})` once. `source` is serialized JSON, and `title` is the workspace display title. Read the result from structured output when available, or the tool's text result. If a write times out or the response is ambiguous, search or list the intended folder before retrying to avoid duplicates.
5. **Verify and report.** Call `get_lesson({id})` using the returned ID. Confirm its title, folder path and stored content. Give the user the verified title, folder path and server-provided opening link. Mention any requested feature that could not be included.

## Progress trackers and study plans

- Discover `progressTracker` with `get_component_schema` and `get_component_examples`. Put a stable component `id` next to `type` in the direct lesson tree. Put literal `title`, `groups`, and optional display settings under `props`. Use unique group IDs and item IDs unique across all groups in the tracker. Completion data belongs to learner interactions in the workspace.
- For an explicitly requested tracker edit, use `get_lesson`, keep unrelated content and preserve the component and item IDs for existing objectives, validate the edited JSON, and call `update_lesson` with the version you read. The same IDs retain their saved progress after labels or groups change.
- For a study plan based on progress, call `get_lesson_tracker_progress` by lesson ID and optional component ID. Use `completed: false` items to choose what to study next. Draft the plan in chat unless the user asks to save it as a lesson.

## Quizzes

- Discover `quiz` with `get_component_schema` and `get_component_examples`. For multiple-choice quizzes with individual answer checks and saved attempt history, use `grading: "question"`. The final check saves the scored attempt. Use `grading: "submit"` for a single whole-quiz submission. Both modes use a stable component ID and literal questions in the direct lesson tree.
- When editing an existing quiz, preserve its component ID so submitted attempts remain attached. Keep the answer key and explanations unless the requested edit calls for changing them.

If setup or authentication remains blocked, identify the failing prerequisite and point the user to **Learning Workspace → Account settings** when a read/write credential is needed. If you have the schema, provide an importable draft and clearly mark it as unsaved.
