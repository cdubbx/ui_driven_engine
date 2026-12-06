import { z } from "zod";

export const id = z.uuid();
export const name = z.string().trim().min(1).max(120).refine((value) => !value.includes("\0"), "Invalid name");
export const description = z.string().trim().max(500).refine((value) => !value.includes("\0"), "Invalid description");
export const email = z.email().max(254).transform((value) => value.trim().toLowerCase());
export const password = z.string().min(12).max(128);
export const registerInput = z.strictObject({ email, password, displayName: name });
export const loginInput = z.strictObject({ email, password });
export const scope = z.enum(["read", "write", "delete"]);
export type AccessScope = z.infer<typeof scope>;
export const source = z.string().max(256_000);
export const version = z.number().int().min(1).max(2_147_483_646);
export const folderInput = z.strictObject({
  name, parentId: id.nullable().default(null), position: z.number().int().min(0).max(100_000).default(0),
});
export const createLessonInput = z.strictObject({
  title: name, description: description.default(""), folderId: id.nullable().default(null), source,
});
export const updateLessonInput = z.strictObject({
  expectedVersion: version, title: name.optional(), description: description.optional(), source: source.optional(),
});
export const progressInput = z.strictObject({
  expectedVersion: version,
  completionStatus: z.enum(["in_progress", "completed"]),
  componentState: z.record(z.string().max(2000), z.json()),
  assessmentResults: z.record(z.string().max(2000), z.json()),
  notes: z.string().max(10_000).refine((value) => !value.includes("\0"), "Invalid notes"),
});
export const credentialInput = z.strictObject({
  name, scopes: z.array(scope).min(1).max(3), expiresInDays: z.number().int().min(1).max(365).default(30),
});

export type User = { id: string; email: string; displayName: string };
export type Folder = { id: string; parentId: string | null; name: string; position: number };
export type LessonSummary = {
  kind: "lesson" | "tracker";
  id: string; folderId: string | null; title: string; description: string; schemaVersion: number; version: number;
  createdAt: string; updatedAt: string; lastAccessedAt: string | null;
};
export type Lesson = LessonSummary & { source: string };
export type Revision = { version: number; folderId: string | null; title: string; description: string; createdAt: string };
export type Progress = Omit<z.infer<typeof progressInput>, "expectedVersion">;
export type Credential = {
  id: string; name: string; scopes: AccessScope[]; createdAt: string; expiresAt: string; revokedAt: string | null;
};
