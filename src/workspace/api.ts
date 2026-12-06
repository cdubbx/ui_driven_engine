import type { QuizAttempt } from "../engine/quiz";
import type { TrackerCompletion } from "../engine/progress-tracker";
import type { Credential, Folder, Lesson, LessonSummary, Progress, Revision, User } from "../server/contracts";

export interface LibraryData {
  folders: Folder[];
  lessons: LessonSummary[];
  recent: LessonSummary[];
  matchingFolders: Folder[];
}

type Responses = {
  account: User; register: User; login: User; logout: { ok: boolean };
  library: LibraryData; folder: Folder;
  "create-folder": Folder; "rename-folder": Folder; "move-folder": Folder; "delete-folder": { id: string };
  "open-lesson": { lesson: Lesson; progress: Progress | null; trackerProgress: TrackerCompletion[]; quizAttempts: QuizAttempt[] };
  "submit-quiz": QuizAttempt;
  "set-tracker-item": TrackerCompletion;
  "create-lesson": Lesson; "update-lesson": Lesson; "move-lesson": Lesson; "delete-lesson": { id: string };
  revisions: Revision[]; restore: Lesson;
  "save-progress": { saved: boolean }; "reset-progress": { reset: boolean };
  credentials: Credential[];
  "create-credential": { credential: Credential; token: string };
  "revoke-credential": Credential;
};

export class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function request<K extends keyof Responses>(action: K, input: object = {}, signal?: AbortSignal): Promise<Responses[K]> {
  const response = await fetch(`/api/workspace/${action}`, {
    method: "POST", keepalive: action === "set-tracker-item" || action === "submit-quiz", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal,
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({})) as { error?: string; details?: string[] };
    const message = [problem.error ?? "The workspace request could not be completed.", ...(problem.details ?? [])].join("\n");
    throw new RequestError(message, response.status);
  }
  return response.json();
}

export function exportLesson(source: string, title: string) {
  const file = new Blob([source], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "lesson"}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
