import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { trackerId } from "../../engine/progress-tracker";
import { z } from "zod";
import { type Actor, requireScope } from "../auth";
import { createLessonInput, folderInput, id, name, source, updateLessonInput, version } from "../contracts";
import { ServiceError } from "../errors";
import { createFolder, deleteFolder, folderTree, getFolder, listFolders, moveFolder, renameFolder } from "../folders";
import { lessonLink, publicError } from "../http";
import {
  createLesson, deleteLesson, getLesson, getTrackerProgress, listLessons, listRevisions, moveLesson, normalizeLesson, restoreRevision, updateLesson,
} from "../lessons";
import { componentExamples, componentSchema, supportedComponents, uiSchema } from "./discovery";

export function workspaceMcp(actor: Actor) {
  const server = new McpServer({ name: "lesson-lab-workspace", version: "1.0.0" });
  function tool<T extends z.ZodRawShape>(
    name: string, description: string, shape: T, mode: "read" | "write" | "delete",
    run: (input: z.output<z.ZodObject<T>>) => unknown | Promise<unknown>,
  ) {
    const schema: z.ZodType = z.strictObject(shape);
    server.registerTool<z.ZodType, z.ZodType>(name, {
      description, inputSchema: schema,
      annotations: { readOnlyHint: mode === "read", destructiveHint: mode === "delete" || name === "restore_lesson_revision", openWorldHint: false },
    }, async (input) => {
      try {
        requireScope(actor, mode);
        const result = await run(input as z.output<z.ZodObject<T>>);
        const payload = { result };
        return { structuredContent: payload, content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
      } catch (error) {
        const problem = publicError(error);
        return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({
          status: problem.status, error: problem.message, details: problem.details,
        }) }] };
      }
    });
  }

  async function trail(folderId: string | null) {
    if (!folderId) return [];
    // A write-only credential may save lessons, but needs read scope for folder names.
    if (!actor.scopes.includes("read")) return null;
    const folders = await listFolders(actor);
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const path: string[] = [];
    for (let node = byId.get(folderId); node; node = node.parentId ? byId.get(node.parentId) : undefined) {
      path.unshift(node.name);
    }
    return path;
  }
  async function linked(lesson: Awaited<ReturnType<typeof getLesson>>) {
    const { source: _, ...metadata } = lesson;
    return { ...metadata, folderPath: await trail(lesson.folderId), url: lessonLink(lesson.id) };
  }
  const parent = id.nullable();
  const query = z.string().trim().min(1).max(120);
  const offset = z.number().int().min(0).max(100_000).optional();
  const component = { type: z.string().min(1).max(64) };

  tool("list_folders", "List this account’s folders. Omit parentId for all folders or pass null for the root.", {
    parentId: parent.optional(),
  }, "read", (input) => listFolders(actor, input));
  tool("get_folder", "Read a folder and its human-readable path.", { id }, "read", async ({ id }) => {
    const folder = await getFolder(actor, id);
    return { ...folder, path: await trail(folder.id) };
  });
  tool("get_folder_tree", "Read the nested folder tree for the authenticated account.", {}, "read", () => folderTree(actor));
  tool("list_lessons", "List up to 200 lesson summaries. Use offset to paginate, folderId null for root, or omit folderId for all lessons.", {
    folderId: parent.optional(), offset,
  }, "read", (input) => listLessons(actor, input));
  tool("search_lessons", "Search your lesson titles and descriptions, case-insensitively.", { query, offset }, "read",
    (input) => listLessons(actor, input));
  tool("get_lesson", "Read a lesson including editable JSON, the current version, folder path and workspace link.", { id }, "read",
    async ({ id }) => {
      const lesson = await getLesson(actor, id);
      return { ...await linked(lesson), source: lesson.source };
    });

  tool("get_lesson_tracker_progress", "Read your saved tracker progress for an owned lesson. Returns groups, item completion statuses and timestamps. Use incomplete items to draft a study plan.", {
    id, componentId: trackerId.optional(),
  }, "read", ({ id, componentId }) => getTrackerProgress(actor, id, componentId));

  tool("create_folder", "Create a folder at the root or inside a parent folder you own.", folderInput.shape, "write",
    (input) => createFolder(actor, input));
  tool("rename_folder", "Rename an owned folder. Sibling names must be unique.", { id, name }, "write",
    (input) => renameFolder(actor, input.id, input.name));
  tool("move_folder", "Move an owned folder into an owned folder or to the root. Cycles are rejected.", { id, parentId: parent }, "write",
    (input) => moveFolder(actor, input.id, input.parentId));

  tool("create_lesson", "Save validated lesson JSON. Provide the JSON document as a source string, and a separate library title.", createLessonInput.shape, "write",
    async (input) => linked(await createLesson(actor, input)));
  tool("update_lesson", "Update title, description or content. Read the current lesson first and supply its expectedVersion.", {
    ...updateLessonInput.shape, id,
  }, "write", async ({ id, ...input }) => linked(await updateLesson(actor, id, input)));
  tool("move_lesson", "Move an owned lesson to an owned folder or root. Provide the current version.", {
    id, folderId: parent, expectedVersion: version,
  }, "write", async (input) => linked(await moveLesson(actor, input.id, input.folderId, input.expectedVersion)));
  tool("get_lesson_revisions", "List up to 100 revision summaries for an owned lesson, newest first.", { id, offset }, "read",
    (input) => listRevisions(actor, input.id, input.offset));
  tool("restore_lesson_revision", "Restore a prior revision’s title, description and JSON as a new version. The current folder is retained.", {
    id, fromVersion: version, expectedVersion: version,
  }, "write", async (input) => linked(await restoreRevision(actor, input.id, input.fromVersion, input.expectedVersion)));

  tool("get_ui_schema", "Discover the v1 document JSON Schema, authoring limits and expression syntax.", {}, "read", () => uiSchema());
  tool("list_supported_components", "List available component types, binding support and event names.", {}, "read", () => supportedComponents());
  tool("get_component_schema", "Read the literal props JSON Schema, binding type and events for one registered component.", component, "read",
    ({ type }) => componentSchema(type));
  tool("get_component_examples", "Read concrete example JSON nodes for a registered type.", component, "read",
    ({ type }) => componentExamples(type));
  tool("validate_lesson", "Validate a full lesson source JSON string using the same rules as saved content.", { source }, "read",
    ({ source }) => {
      try {
        const doc = normalizeLesson(source);
        return { valid: true, version: doc.version, title: doc.metadata.title };
      } catch (error) {
        if (!(error instanceof ServiceError)) throw error;
        return { valid: false, errors: error.details ?? [error.message] };
      }
    });

  tool("delete_empty_folder", "Permanently delete an empty folder after explicit user approval. Scope: delete. Supply its exact current name as confirmation.", {
    id, confirmation: name,
  }, "delete", (input) => deleteFolder(actor, input.id, input.confirmation));
  tool("delete_lesson", "Permanently delete a lesson, its revisions and progress after explicit user approval. Scope: delete. Supply its exact title and current version.", {
    id, expectedVersion: version, confirmation: name,
  }, "delete", (input) => deleteLesson(actor, input.id, input.expectedVersion, input.confirmation));
  return server;
}
