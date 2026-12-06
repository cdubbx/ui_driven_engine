import type { PoolClient } from "pg";
import type { z } from "zod";
import { findSubmissionQuiz, gradeChoices, type QuizAttempt, type QuizResult } from "../engine/quiz";
import { componentSchemas, contracts } from "../components/contracts";
import { SOURCE_LIMIT, parseDocument } from "../engine/document";
import { trackerDefinitions, trackerSummary, type TrackerCompletion } from "../engine/progress-tracker";
import { requireScope, type Actor } from "./auth";
import { type Lesson, type LessonSummary, type Progress, type Revision, type createLessonInput, type progressInput, type updateLessonInput } from "./contracts";
import { database, transaction } from "./db/pool";
import { required, ServiceError } from "./errors";
import { verifyFolder } from "./folders";

const summary = `id, CASE WHEN content #>> '{root,type}' = 'progressTracker' THEN 'tracker' ELSE 'lesson' END AS kind,
 folder_id AS "folderId", title, description, schema_version AS "schemaVersion",
 version, created_at AS "createdAt", updated_at AS "updatedAt", last_accessed_at AS "lastAccessedAt"`;
const fields = `${summary}, content`;
type LessonRow = Omit<Lesson, "source"> & { content: unknown };

export function normalizeLesson(source: string) {
  const result = parseDocument(source, componentSchemas);
  if (!result.document) throw new ServiceError(422, "Lesson JSON failed validation.", result.errors);
  if (jsonb(result.document).length > SOURCE_LIMIT) throw new ServiceError(422, "Normalized lesson exceeds the character limit.");
  return result.document;
}

function jsonb(value: unknown) {
  const pending = [value];
  while (pending.length) {
    const current = pending.pop();
    if (typeof current === "string" && (current.includes("\0") || !current.isWellFormed())) {
      throw new ServiceError(422, "Text contains a character PostgreSQL cannot store.");
    }
    if (typeof current === "object" && current !== null) {
      for (const [key, child] of Object.entries(current)) pending.push(key, child);
    }
  }
  return JSON.stringify(value);
}

function materialize(row: LessonRow): Lesson {
  const { content, ...metadata } = row;
  const formatted = JSON.stringify(content, null, 2) + "\n";
  return { ...metadata, source: formatted.length <= SOURCE_LIMIT ? formatted : JSON.stringify(content) };
}

async function lessonForUpdate(client: PoolClient, actor: Actor, id: string, expectedVersion: number) {
  const row = required((await client.query<LessonRow>(
    `SELECT ${fields} FROM lessons WHERE user_id = $1 AND id = $2 FOR UPDATE`, [actor.userId, id],
  )).rows[0], "Lesson");
  if (row.version !== expectedVersion) throw new ServiceError(409, `Lesson changed to version ${row.version}. Reload and review the latest version.`);
  return row;
}

async function recordRevision(client: PoolClient, actor: Actor, lessonId: string) {
  await client.query(`INSERT INTO lesson_revisions(user_id,lesson_id,version,folder_id,title,description,schema_version,content)
    SELECT user_id,id,version,folder_id,title,description,schema_version,content FROM lessons WHERE user_id = $1 AND id = $2`,
  [actor.userId, lessonId]);
}

export async function listLessons(actor: Actor, filters: { folderId?: string | null; query?: string; recent?: boolean; offset?: number } = {}) {
  requireScope(actor, "read");
  if (filters.folderId) {
    required((await database().query("SELECT id FROM folders WHERE user_id = $1 AND id = $2", [actor.userId, filters.folderId])).rows[0], "Folder");
  }
  const recent = filters.recent ?? false;
  return (await database().query<LessonSummary>(
    `SELECT ${summary} FROM lessons WHERE user_id = $1
     AND ($2::boolean IS FALSE OR folder_id IS NOT DISTINCT FROM $3::uuid)
     AND ($4 = '' OR strpos(lower(title || ' ' || description), lower($4)) > 0)
     AND ($5::boolean IS FALSE OR last_accessed_at IS NOT NULL)
     ORDER BY ${recent ? "last_accessed_at DESC, id" : "lower(title), id"} LIMIT $6 OFFSET $7`,
    [actor.userId, filters.folderId !== undefined, filters.folderId ?? null, filters.query ?? "", recent, recent ? 10 : 200, filters.offset ?? 0],
  )).rows;
}

export async function getLesson(actor: Actor, id: string) {
  requireScope(actor, "read");
  return materialize(required((await database().query<LessonRow>(
    `SELECT ${fields} FROM lessons WHERE user_id = $1 AND id = $2`, [actor.userId, id],
  )).rows[0], "Lesson"));
}

export async function openLesson(actor: Actor, id: string) {
  requireScope(actor, "read");
  return transaction(async (client) => {
    const { rows: [row] } = await client.query<LessonRow>(
      `UPDATE lessons SET last_accessed_at = now() WHERE user_id = $1 AND id = $2 RETURNING ${fields}`, [actor.userId, id],
    );
    const lesson = materialize(required(row, "Lesson"));
    const { rows: [progress] } = await client.query<Progress>(
      `UPDATE lesson_progress SET last_accessed_at = now() WHERE user_id = $1 AND lesson_id = $2
       RETURNING completion_status AS "completionStatus", component_state AS "componentState",
       assessment_results AS "assessmentResults", notes`, [actor.userId, id],
    );
    const trackerProgress = await readTrackerRows(client, actor.userId, id);
    const { rows: quizRows } = await client.query<QuizRow>(`
      SELECT ${quizColumns} FROM lesson_quiz_attempts WHERE user_id = $1 AND lesson_id = $2
      ORDER BY submitted_at DESC, attempt_id DESC`, [actor.userId, id]);
    return { lesson, progress: progress ?? null, trackerProgress, quizAttempts: quizRows.map(quizAttempt) };
  });
}

export async function createLesson(actor: Actor, input: z.infer<typeof createLessonInput>) {
  requireScope(actor, "write");
  const content = normalizeLesson(input.source);
  return transaction(async (client) => {
    await verifyFolder(client, actor, input.folderId);
    const { rows: [row] } = await client.query<LessonRow>(
      `INSERT INTO lessons(user_id,folder_id,title,description,content,schema_version)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${fields}`,
      [actor.userId, input.folderId, input.title, input.description, JSON.stringify(content), content.version],
    );
    await recordRevision(client, actor, row.id);
    return materialize(row);
  });
}

export async function updateLesson(actor: Actor, id: string, input: z.infer<typeof updateLessonInput>) {
  requireScope(actor, "write");
  const content = input.source === undefined ? undefined : normalizeLesson(input.source);
  if (content === undefined && input.title === undefined && input.description === undefined) {
    throw new ServiceError(422, "Supply a title, description, or JSON document to update.");
  }
  return transaction(async (client) => {
    await lessonForUpdate(client, actor, id, input.expectedVersion);
    const { rows: [row] } = await client.query<LessonRow>(`
      UPDATE lessons SET title = COALESCE($3,title), description = COALESCE($4,description), content = COALESCE($5,content),
       schema_version = COALESCE($6,schema_version), version = version + 1, updated_at = now()
      WHERE user_id = $1 AND id = $2 RETURNING ${fields}`,
    [actor.userId, id, input.title ?? null, input.description ?? null, content ? JSON.stringify(content) : null, content?.version ?? null]);
    await recordRevision(client, actor, id);
    return materialize(row);
  });
}

export async function moveLesson(actor: Actor, id: string, folderId: string | null, expectedVersion: number) {
  requireScope(actor, "write");
  return transaction(async (client) => {
    await verifyFolder(client, actor, folderId);
    await lessonForUpdate(client, actor, id, expectedVersion);
    const { rows: [row] } = await client.query<LessonRow>(
      `UPDATE lessons SET folder_id = $3, version = version + 1, updated_at = now()
       WHERE user_id = $1 AND id = $2 RETURNING ${fields}`, [actor.userId, id, folderId],
    );
    await recordRevision(client, actor, id);
    return materialize(row);
  });
}

export async function deleteLesson(actor: Actor, id: string, expectedVersion: number, confirmation: string) {
  requireScope(actor, "delete");
  return transaction(async (client) => {
    const lesson = await lessonForUpdate(client, actor, id, expectedVersion);
    if (lesson.title !== confirmation) throw new ServiceError(422, "Enter the current lesson title to confirm deletion.");
    await client.query("DELETE FROM lessons WHERE user_id = $1 AND id = $2", [actor.userId, id]);
    return { id };
  });
}

export async function listRevisions(actor: Actor, id: string, offset = 0) {
  requireScope(actor, "read");
  required((await database().query("SELECT id FROM lessons WHERE user_id = $1 AND id = $2", [actor.userId, id])).rows[0], "Lesson");
  return (await database().query<Revision>(
    `SELECT version, folder_id AS "folderId", title, description, created_at AS "createdAt" FROM lesson_revisions
     WHERE user_id = $1 AND lesson_id = $2 ORDER BY version DESC LIMIT 100 OFFSET $3`, [actor.userId, id, offset],
  )).rows;
}

export async function restoreRevision(actor: Actor, id: string, fromVersion: number, expectedVersion: number) {
  requireScope(actor, "write");
  return transaction(async (client) => {
    await lessonForUpdate(client, actor, id, expectedVersion);
    const revision = required((await client.query<{ title: string; description: string; content: unknown }>(
      "SELECT title,description,content FROM lesson_revisions WHERE user_id = $1 AND lesson_id = $2 AND version = $3",
      [actor.userId, id, fromVersion],
    )).rows[0], "Revision");
    const content = normalizeLesson(JSON.stringify(revision.content));
    const { rows: [row] } = await client.query<LessonRow>(
      `UPDATE lessons SET title = $3, description = $4, content = $5,
       schema_version = $6, version = version + 1, updated_at = now()
       WHERE user_id = $1 AND id = $2 RETURNING ${fields}`,
      [actor.userId, id, revision.title, revision.description, JSON.stringify(content), content.version],
    );
    await recordRevision(client, actor, id);
    return materialize(row);
  });
}

export async function saveProgress(actor: Actor, id: string, input: z.infer<typeof progressInput>) {
  requireScope(actor, "write");
  const state = jsonb(input.componentState);
  const assessments = jsonb(input.assessmentResults);
  if (state.length + assessments.length > 200_000) throw new ServiceError(422, "Lesson progress exceeds the storage limit.");
  return transaction(async (client) => {
    await lessonForUpdate(client, actor, id, input.expectedVersion);
    await client.query(`INSERT INTO lesson_progress(user_id,lesson_id,completion_status,component_state,assessment_results,notes)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (user_id,lesson_id) DO UPDATE SET
      completion_status = excluded.completion_status, component_state = excluded.component_state,
      assessment_results = excluded.assessment_results, notes = excluded.notes, last_accessed_at = now(), updated_at = now()`,
    [actor.userId, id, input.completionStatus, state, assessments, input.notes]);
    return { saved: true };
  });
}

export async function resetProgress(actor: Actor, id: string, expectedVersion: number) {
  requireScope(actor, "write");
  return transaction(async (client) => {
    await lessonForUpdate(client, actor, id, expectedVersion);
    await client.query("DELETE FROM lesson_progress WHERE user_id = $1 AND lesson_id = $2", [actor.userId, id]);
    await client.query("DELETE FROM lesson_tracker_progress WHERE user_id = $1 AND lesson_id = $2", [actor.userId, id]);
    return { reset: true };
  });
}

const trackerColumns = 'component_id AS "componentId", item_id AS "itemId", completed, completed_at AS "completedAt"';
type TrackerRow = Omit<TrackerCompletion, "completedAt"> & { completedAt: Date | null };

function trackerCompletion(row: TrackerRow): TrackerCompletion {
  return { ...row, completedAt: row.completedAt?.toISOString() ?? null };
}

async function readTrackerRows(client: PoolClient, userId: string, lessonId: string) {
  const { rows } = await client.query<TrackerRow>(`
    SELECT ${trackerColumns} FROM lesson_tracker_progress WHERE user_id = $1 AND lesson_id = $2`, [userId, lessonId]);
  return rows.map(trackerCompletion);
}

export async function setTrackerItem(actor: Actor, input: {
  id: string; expectedVersion: number; componentId: string; itemId: string; completed: boolean;
}) {
  requireScope(actor, "write");
  const { id, expectedVersion, componentId, itemId, completed } = input;
  return transaction(async (client) => {
    const lesson = await lessonForUpdate(client, actor, id, expectedVersion);
    const tracker = required(trackerDefinitions(normalizeLesson(JSON.stringify(lesson.content))).get(componentId), "Tracker");
    if (!tracker.groups.some(({ items }) => items.some((item) => item.id === itemId))) {
      throw new ServiceError(404, "Tracker item was not found.");
    }
    if (!completed && !tracker.config.allowUncomplete) throw new ServiceError(422, "This tracker does not allow uncompletion.");
    const { rows: [row] } = await client.query<TrackerRow>(`
      INSERT INTO lesson_tracker_progress (user_id, lesson_id, component_id, item_id, completed, completed_at)
      VALUES ($1,$2,$3,$4,$5,CASE WHEN $5 THEN now() END)
      ON CONFLICT (user_id, lesson_id, component_id, item_id) DO UPDATE
      SET completed = excluded.completed,
          completed_at = CASE WHEN excluded.completed THEN COALESCE(lesson_tracker_progress.completed_at, excluded.completed_at) END
      RETURNING ${trackerColumns}`, [actor.userId, id, componentId, itemId, completed]);
    return trackerCompletion(row);
  });
}

export async function getTrackerProgress(actor: Actor, id: string, componentId?: string) {
  requireScope(actor, "read");
  return transaction(async (client) => {
    const { rows: [lesson] } = await client.query<{ content: unknown; version: number }>(
      "SELECT content, version FROM lessons WHERE user_id = $1 AND id = $2 FOR SHARE", [actor.userId, id],
    );
    const { content, version } = required(lesson, "Lesson");
    const definitions = trackerDefinitions(normalizeLesson(JSON.stringify(content)));
    const selected = componentId === undefined
      ? [...definitions]
      : [[componentId, required(definitions.get(componentId), "Tracker")] as const];
    const completions = await readTrackerRows(client, actor.userId, id);
    const byComponent = new Map<string, Map<string, TrackerCompletion>>();
    for (const completion of completions) {
      let items = byComponent.get(completion.componentId);
      if (!items) byComponent.set(completion.componentId, items = new Map());
      items.set(completion.itemId, completion);
    }

    return {
      lessonId: id, version,
      trackers: selected.map(([componentId, tracker]) => {
        const states = byComponent.get(componentId);
        const { counts, ...summary } = trackerSummary(tracker.groups, (itemId) => states?.get(itemId)?.completed ?? false);
        return {
          componentId, title: tracker.title, description: tracker.description, ...summary,
          groups: tracker.groups.map((group, index) => ({
            ...group, completed: counts[index].completed, total: counts[index].total,
            items: group.items.map((item) => {
              const state = states?.get(item.id);
              return { ...item, completed: state?.completed ?? false, completedAt: state?.completedAt ?? null };
            }),
          })),
        };
      }),
    };
  });
}

const quizColumns = 'component_id AS "componentId", attempt_id AS id, result, submitted_at AS "submittedAt"';
type QuizRow = { componentId: string; id: string; result: QuizResult; submittedAt: Date };
const quizAttempt = (row: QuizRow): QuizAttempt => ({
  id: row.id, componentId: row.componentId, submittedAt: row.submittedAt.toISOString(), ...row.result,
});

export async function submitQuiz(actor: Actor, input: {
  id: string; expectedVersion: number; componentId: string; attemptId: string; answers: number[];
}) {
  requireScope(actor, "write");
  const { id, expectedVersion, componentId, attemptId, answers } = input;
  return transaction(async (client) => {
    const lesson = await lessonForUpdate(client, actor, id, expectedVersion);
    const key = [actor.userId, id, componentId, attemptId];
    const { rows: [existing] } = await client.query<QuizRow>(`
      SELECT ${quizColumns} FROM lesson_quiz_attempts WHERE user_id=$1 AND lesson_id=$2 AND component_id=$3 AND attempt_id=$4`, key);
    if (existing) return quizAttempt(existing);
    const { root } = normalizeLesson(JSON.stringify(lesson.content));
    const node = required(findSubmissionQuiz(root, componentId), "Graded quiz");
    const { questions } = contracts.quiz.schema.parse(node.props);
    const result = gradeChoices(questions, answers);
    if (!result) throw new ServiceError(422, "Select one valid answer for every question.");
    const { rows: [saved] } = await client.query<QuizRow>(`
      INSERT INTO lesson_quiz_attempts (user_id,lesson_id,component_id,attempt_id,result)
      VALUES ($1,$2,$3,$4,$5) RETURNING ${quizColumns}`, [...key, JSON.stringify(result)]);
    return quizAttempt(saved);
  });
}
