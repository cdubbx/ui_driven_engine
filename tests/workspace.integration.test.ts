// @vitest-environment node
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCredential, getSession, login, logout, mcpActor, register, revokeCredential, type Actor } from "../src/server/auth";
import { migrate } from "../src/server/db/migrate";
import { closeDatabase, database } from "../src/server/db/pool";
import { createFolder, deleteFolder, getFolder, moveFolder, renameFolder } from "../src/server/folders";
import {
  createLesson, deleteLesson, getLesson, getTrackerProgress, listLessons, listRevisions, moveLesson, openLesson, resetProgress, restoreRevision,
  saveProgress, setTrackerItem, submitQuiz, updateLesson,
} from "../src/server/lessons";
import reading from "../src/examples/os_reading_tracker.json";
import address from "../src/examples/address_translation.json";

const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const source = JSON.stringify(address);
const password = "a-local-test-password-123";
const suffix = randomUUID();

integration("PostgreSQL workspace", () => {
  let first: Awaited<ReturnType<typeof register>>;
  let second: Awaited<ReturnType<typeof register>>;
  let a: Actor;
  let b: Actor;
  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    await migrate();
    first = await register({ email: `first-${suffix}@example.test`, displayName: "First", password });
    second = await register({ email: `second-${suffix}@example.test`, displayName: "Second", password });
    a = (await getSession(first.token)).actor;
    b = (await getSession(second.token)).actor;
  });

  afterAll(async () => {
    if (a && b) {
      for (const actor of [a, b]) {
        await database().query("DELETE FROM users WHERE id = $1", [actor.userId]);
      }
    }
    await closeDatabase();
  });

  it("validates passwords, expires sessions, and revokes signed-out sessions", async () => {
    const email = first.user.email;
    await expect(login({ email, password: "incorrect-password" })).rejects.toMatchObject({ status: 401 });
    const { token } = await login({ email, password });
    expect((await getSession(token)).user.id).toBe(a.userId);
    await logout(token);
    await expect(getSession(token)).rejects.toMatchObject({ status: 401 });
    await database().query("UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE user_id = $1", [b.userId]);
    await expect(getSession(second.token)).rejects.toMatchObject({ status: 401 });
  });

  it("isolates folder and lesson reads, writes, moves, deletion, revisions, and progress", async () => {
    const folder = await createFolder(a, { name: "Private folder", parentId: null, position: 0 });
    const otherFolder = await createFolder(b, { name: "Other folder", parentId: null, position: 0 });
    const lesson = await createLesson(a, { title: "Private lesson", description: "", folderId: folder.id, source });
    expect((await listLessons(b)).some(({ id }) => id === lesson.id)).toBe(false);
    const operations = [
      () => getFolder(b, folder.id), () => renameFolder(b, folder.id, "Attempt"), () => moveFolder(b, folder.id, null),
      () => moveFolder(a, folder.id, otherFolder.id), () => deleteFolder(b, folder.id, folder.name),
      () => getLesson(b, lesson.id), () => openLesson(b, lesson.id),
      () => updateLesson(b, lesson.id, { title: "Attempt", expectedVersion: 1 }),
      () => moveLesson(b, lesson.id, null, 1), () => moveLesson(a, lesson.id, otherFolder.id, 1),
      () => deleteLesson(b, lesson.id, 1, lesson.title), () => listRevisions(b, lesson.id),
      () => saveProgress(b, lesson.id, { expectedVersion: 1, completionStatus: "completed", assessmentResults: {}, componentState: {}, notes: "" }),
      () => resetProgress(b, lesson.id, 1),
    ];
    for (const operation of operations) await expect(operation()).rejects.toMatchObject({ status: 404 });
    expect((await getLesson(a, lesson.id)).title).toBe(lesson.title);
  });

  it("prevents circular and concurrent hierarchy moves and nonempty deletion", async () => {
    const parent = await createFolder(a, { name: "Parent", parentId: null, position: 0 });
    const child = await createFolder(a, { name: "Child", parentId: parent.id, position: 0 });
    await expect(moveFolder(a, parent.id, child.id)).rejects.toMatchObject({ status: 422 });
    await expect(deleteFolder(a, parent.id, parent.name)).rejects.toMatchObject({ status: 409 });
    const sibling = await createFolder(a, { name: "Sibling", parentId: null, position: 0 });
    const outcomes = await Promise.allSettled([moveFolder(a, parent.id, sibling.id), moveFolder(a, sibling.id, parent.id)]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    await expect(deleteFolder(a, child.id, "wrong")).rejects.toMatchObject({ status: 422 });
    await expect(deleteFolder(a, child.id, child.name)).resolves.toEqual({ id: child.id });
  });

  it("validates stored JSON, detects concurrent writes, and restores revisions and learning state", async () => {
    await expect(createLesson(a, { title: "Invalid", description: "", folderId: null, source: "{}" })).rejects.toMatchObject({ status: 422 });
    const lesson = await createLesson(a, { title: "Original", description: "Version one", folderId: null, source });
    const attempts = await Promise.allSettled(["First update", "Second update"].map((title) =>
      updateLesson(a, lesson.id, { title, expectedVersion: 1 })));
    expect(attempts.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(attempts.find((entry) => entry.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    expect((await listRevisions(a, lesson.id)).map(({ version }) => version)).toEqual([2, 1]);
    await saveProgress(a, lesson.id, {
      expectedVersion: 2, completionStatus: "completed", componentState: { bindings: { address: 256 } },
      assessmentResults: { quiz: { correct: true } }, notes: "A saved note",
    });
    const restored = await restoreRevision(a, lesson.id, 1, 2);
    expect(restored).toMatchObject({ title: "Original", version: 3 });
    const opened = await openLesson(a, lesson.id);
    expect(opened.lesson.lastAccessedAt).toBeTruthy();
    expect(opened.progress).toMatchObject({ assessmentResults: { quiz: { correct: true } }, notes: "A saved note" });
    await expect(saveProgress(a, lesson.id, { expectedVersion: 2, completionStatus: "in_progress", componentState: {},
      assessmentResults: {}, notes: "" })).rejects.toMatchObject({ status: 409 });
    await resetProgress(a, lesson.id, 3);
    expect((await openLesson(a, lesson.id)).progress).toBeNull();
  });

  it("requires an unexpired owned bearer credential and revokes it immediately", async () => {
    const { token, credential } = await createCredential(a, { name: "Reader", scopes: ["read"], expiresInDays: 1 });
    const actor = await mcpActor(`Bearer ${token}`);
    expect(actor).toEqual({ userId: a.userId, scopes: ["read"] });
    await expect(createFolder(actor, { name: "Denied", parentId: null, position: 0 })).rejects.toMatchObject({ status: 403 });
    await expect(revokeCredential(b, credential.id)).rejects.toMatchObject({ status: 404 });
    await revokeCredential(a, credential.id);
    await expect(mcpActor(`Bearer ${token}`)).rejects.toMatchObject({ status: 401 });
    await expect(mcpActor(null)).rejects.toMatchObject({ status: 401 });
  });

  it("isolates tracker rows and preserves stable completions through lesson revisions and reset", async () => {
    const source = JSON.stringify(reading);
    const lesson = await createLesson(a, { title: "Reading tracker", description: "", folderId: null, source });
    const input = { id: lesson.id, expectedVersion: 1, componentId: reading.root.id, itemId: "ch13", completed: true };
    await expect(getTrackerProgress(b, lesson.id)).rejects.toMatchObject({ status: 404 });
    await expect(setTrackerItem(b, input)).rejects.toMatchObject({ status: 404 });
    await expect(setTrackerItem(a, { ...input, itemId: "unknown" })).rejects.toMatchObject({ status: 404 });
    await expect(setTrackerItem({ ...a, scopes: ["read"] }, input)).rejects.toMatchObject({ status: 403 });

    const [first, second] = await Promise.all([setTrackerItem(a, input), setTrackerItem(a, { ...input, itemId: "ch14" })]);
    expect(first).toMatchObject({ completed: true, completedAt: expect.any(String) });
    expect(await setTrackerItem(a, input)).toEqual(first);
    expect((await openLesson(a, lesson.id)).trackerProgress).toEqual(expect.arrayContaining([first, second]));
    expect((await getLesson(a, lesson.id)).source).toEqual(lesson.source);
    expect((await getTrackerProgress(a, lesson.id)).trackers[0]).toMatchObject({ completed: 2, total: 27, percentage: 7 });

    const changed = structuredClone(reading);
    const [from, to] = changed.root.props.groups;
    to.items.push({ ...from.items.shift()!, label: "Chapter 13" });
    from.items.shift();
    to.items.push({ id: "extra", label: "New chapter" });
    const revised = await updateLesson(a, lesson.id, { expectedVersion: 1, source: JSON.stringify(changed) });
    await expect(setTrackerItem(a, input)).rejects.toMatchObject({ status: 409 });
    const summary = (await getTrackerProgress(a, lesson.id, reading.root.id)).trackers[0];
    expect(summary.completed).toBe(1);
    expect(summary.groups.flatMap(({ items }) => items)).not.toContainEqual(expect.objectContaining({ id: "ch14" }));
    expect(summary.groups[1].items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "ch13", label: "Chapter 13", completed: true, completedAt: first.completedAt }),
      expect.objectContaining({ id: "extra", completed: false, completedAt: null }),
    ]));
    const incomplete = await setTrackerItem(a, { ...input, expectedVersion: revised.version, completed: false });
    expect(incomplete).toMatchObject({ completed: false, completedAt: null });
    await resetProgress(a, lesson.id, revised.version);
    expect((await openLesson(a, lesson.id)).trackerProgress).toEqual([]);
  });

  it("grades valid submissions server-side, deduplicates retries, and protects saved attempts", async () => {
    const source = JSON.stringify({ version: 1, metadata: { id: "graded_test", title: "Quiz" }, root: {
      type: "quiz", id: "graded-quiz", props: { grading: "submit", questions: [{
        kind: "multipleChoice", question: { prompt: "Which number is even?", options: ["1", "2"], answer: 1, explanation: "Two is divisible by two." },
      }] },
    } });
    const lesson = await createLesson(a, { title: "Quiz", description: "", folderId: null, source });
    const input = { id: lesson.id, expectedVersion: 1, componentId: "graded-quiz", attemptId: randomUUID(), answers: [1] };
    await expect(submitQuiz(b, input)).rejects.toMatchObject({ status: 404 });
    await expect(submitQuiz(a, { ...input, answers: [2] })).rejects.toMatchObject({ status: 422 });
    await expect(submitQuiz(a, { ...input, answers: [] })).rejects.toMatchObject({ status: 422 });
    const [first, retry] = await Promise.all([submitQuiz(a, input), submitQuiz(a, input)]);
    expect(first).toEqual(retry);
    expect(first).toMatchObject({ score: 1, total: 1, results: [{ selected: "2", correct: "2", isCorrect: true }] });
    const miss = await submitQuiz(a, { ...input, attemptId: randomUUID(), answers: [0] });
    expect(miss).toMatchObject({ score: 0, total: 1, results: [{ selected: "1", correct: "2", isCorrect: false }] });
    await resetProgress(a, lesson.id, 1);
    expect((await openLesson(a, lesson.id)).quizAttempts).toEqual([miss, first]);
    expect((await getLesson(a, lesson.id)).source).toEqual(lesson.source);
  });

  it("reads persisted lessons after restarting the app service process", async () => {
    const lesson = await createLesson(a, { title: "After restart", description: "", folderId: null, source: JSON.stringify(reading) });
    await setTrackerItem(a, { id: lesson.id, expectedVersion: 1, componentId: reading.root.id, itemId: "ch13", completed: true });
    const script = `
      const { getSession } = require('./src/server/auth.ts');
      const { openLesson } = require('./src/server/lessons.ts');
      const { closeDatabase } = require('./src/server/db/pool.ts');
      getSession(process.env.LESSON_TEST_SESSION).then(({ actor }) => openLesson(actor, process.env.LESSON_TEST_ID))
        .then(({ lesson, trackerProgress }) => console.log(JSON.stringify({ title: lesson.title, schema: JSON.parse(lesson.source).version, completed: trackerProgress[0].completed })))
        .catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(closeDatabase);
    `;
    await closeDatabase();
    const result = execFileSync(process.execPath, ["--import", "tsx", "-e", script], {
      env: { ...process.env, LESSON_TEST_SESSION: first.token, LESSON_TEST_ID: lesson.id },
      encoding: "utf8", timeout: 10_000,
    });
    expect(JSON.parse(result)).toEqual({ title: lesson.title, schema: 1, completed: true });
  });
});
