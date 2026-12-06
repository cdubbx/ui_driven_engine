import { trackerId } from "../../../../engine/progress-tracker";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  COOKIE_NAME, SESSION_SECONDS, createCredential, getSession, listCredentials, login, logout, register, revokeCredential,
} from "../../../../server/auth";
import {
  createLessonInput, credentialInput, folderInput, id, loginInput, name, progressInput, registerInput, updateLessonInput, version,
} from "../../../../server/contracts";
import { createFolder, deleteFolder, getFolder, listFolders, moveFolder, renameFolder } from "../../../../server/folders";
import { appOrigin, boundedJson, publicError, verifyOrigin } from "../../../../server/http";
import {
  createLesson, deleteLesson, listLessons, listRevisions, moveLesson, openLesson, resetProgress, restoreRevision, saveProgress, setTrackerItem, submitQuiz, updateLesson,
} from "../../../../server/lessons";
import { ServiceError } from "../../../../server/errors";

export const runtime = "nodejs";

const noCache = { "Cache-Control": "no-store" };
const identifier = z.strictObject({ id });
const expected = z.strictObject({ id, expectedVersion: version });
const query = z.string().trim().max(120).optional();
const offset = z.number().int().min(0).max(100_000).optional();
const sessionCookie = { httpOnly: true, sameSite: "strict", path: "/" } as const;

function response(value: unknown) {
  return NextResponse.json(value, { headers: noCache });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  try {
    verifyOrigin(request, true);
    const { action } = await params;
    const token = request.cookies.get(COOKIE_NAME)?.value;
    if (action === "register" || action === "login") {
      const body = await boundedJson(request);
      const account = action === "register" ? await register(registerInput.parse(body)) : await login(loginInput.parse(body));
      const reply = response(account.user);
      reply.cookies.set(COOKIE_NAME, account.token, { ...sessionCookie, secure: appOrigin().startsWith("https:"), maxAge: SESSION_SECONDS });
      return reply;
    }
    if (action === "logout") {
      await logout(token);
      const reply = response({ ok: true });
      reply.cookies.set(COOKIE_NAME, "", { ...sessionCookie, secure: appOrigin().startsWith("https:"), maxAge: 0 });
      return reply;
    }
    const { user, actor } = await getSession(token);
    const body = await boundedJson(request);
    switch (action) {
      case "account": return response(user);
      case "library": {
        const input = z.strictObject({ query, offset }).parse(body);
        const [folders, lessons, recent] = await Promise.all([
          listFolders(actor), listLessons(actor, input), listLessons(actor, { recent: true }),
        ]);
        const match = input.query?.toLowerCase();
        return response({ folders, lessons, recent, matchingFolders: match ? folders.filter((folder) => folder.name.toLowerCase().includes(match)) : [] });
      }
      case "folder": return response(await getFolder(actor, identifier.parse(body).id));
      case "create-folder": return response(await createFolder(actor, folderInput.parse(body)));
      case "rename-folder": {
        const input = identifier.extend({ name }).parse(body);
        return response(await renameFolder(actor, input.id, input.name));
      }
      case "move-folder": {
        const input = identifier.extend({ parentId: id.nullable() }).parse(body);
        return response(await moveFolder(actor, input.id, input.parentId));
      }
      case "delete-folder": {
        const input = identifier.extend({ confirmation: name }).parse(body);
        return response(await deleteFolder(actor, input.id, input.confirmation));
      }
      case "open-lesson": return response(await openLesson(actor, identifier.parse(body).id));
      case "create-lesson": return response(await createLesson(actor, createLessonInput.parse(body)));
      case "update-lesson": {
        const { id: lessonId, ...input } = updateLessonInput.extend({ id }).parse(body);
        return response(await updateLesson(actor, lessonId, input));
      }
      case "move-lesson": {
        const input = expected.extend({ folderId: id.nullable() }).parse(body);
        return response(await moveLesson(actor, input.id, input.folderId, input.expectedVersion));
      }
      case "delete-lesson": {
        const input = expected.extend({ confirmation: name }).parse(body);
        return response(await deleteLesson(actor, input.id, input.expectedVersion, input.confirmation));
      }
      case "revisions": {
        const input = identifier.extend({ offset }).parse(body);
        return response(await listRevisions(actor, input.id, input.offset));
      }
      case "restore": {
        const input = expected.extend({ fromVersion: version }).parse(body);
        return response(await restoreRevision(actor, input.id, input.fromVersion, input.expectedVersion));
      }
      case "save-progress": {
        const { id: lessonId, ...input } = progressInput.extend({ id }).parse(body);
        return response(await saveProgress(actor, lessonId, input));
      }
      case "submit-quiz": {
        const input = expected.extend({
          componentId: trackerId, attemptId: id, answers: z.array(z.number().int().min(0).max(11)).min(1).max(20),
        }).parse(body);
        return response(await submitQuiz(actor, input));
      }
      case "set-tracker-item": {
        const input = expected.extend({ componentId: trackerId, itemId: trackerId, completed: z.boolean() }).parse(body);
        return response(await setTrackerItem(actor, input));
      }
      case "reset-progress": {
        const input = expected.parse(body);
        return response(await resetProgress(actor, input.id, input.expectedVersion));
      }
      case "credentials": return response(await listCredentials(actor));
      case "create-credential": return response(await createCredential(actor, credentialInput.parse(body)));
      case "revoke-credential": return response(await revokeCredential(actor, identifier.parse(body).id));
      default: throw new ServiceError(404, "Unknown workspace operation.");
    }
  } catch (error) {
    const failure = publicError(error);
    return NextResponse.json({ error: failure.message, details: failure.details }, { status: failure.status, headers: noCache });
  }
}
