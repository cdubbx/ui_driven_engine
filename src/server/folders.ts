import type { PoolClient } from "pg";
import type { z } from "zod";
import { requireScope, type Actor } from "./auth";
import { type Folder, type folderInput } from "./contracts";
import { database, transaction } from "./db/pool";
import { databaseCode, required, ServiceError } from "./errors";

const fields = 'id, parent_folder_id AS "parentId", name, position';
export const MAX_DEPTH = 24;

export async function lockWorkspace(client: PoolClient, actor: Actor) {
  await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [actor.userId]);
}

export async function verifyFolder(client: PoolClient, actor: Actor, id: string | null) {
  if (id === null) return;
  required((await client.query("SELECT id FROM folders WHERE user_id = $1 AND id = $2 FOR KEY SHARE",
    [actor.userId, id])).rows[0], "Folder");
}

export async function listFolders(actor: Actor, filters: { parentId?: string | null; query?: string } = {}) {
  requireScope(actor, "read");
  return (await database().query<Folder>(
    `SELECT ${fields} FROM folders WHERE user_id = $1
     AND ($2::boolean IS FALSE OR parent_folder_id IS NOT DISTINCT FROM $3::uuid)
     AND ($4 = '' OR strpos(lower(name), lower($4)) > 0)
     ORDER BY position, lower(name), id`, [actor.userId, filters.parentId !== undefined, filters.parentId ?? null, filters.query ?? ""],
  )).rows;
}

export async function getFolder(actor: Actor, id: string) {
  requireScope(actor, "read");
  return required((await database().query<Folder>(
    `SELECT ${fields} FROM folders WHERE user_id = $1 AND id = $2`, [actor.userId, id],
  )).rows[0], "Folder");
}

export async function folderTree(actor: Actor) {
  type FolderNode = Folder & { children: FolderNode[] };
  const folders = await listFolders(actor);
  const nodes = new Map<string, FolderNode>(folders.map((folder) => [folder.id, { ...folder, children: [] }]));
  const roots: FolderNode[] = [];
  for (const node of nodes.values()) {
    if (node.parentId === null) roots.push(node);
    else nodes.get(node.parentId)?.children.push(node);
  }
  return roots;
}

async function ancestry(client: PoolClient, actor: Actor, folderId: string | null) {
  return (await client.query<{ id: string }>(`
    WITH RECURSIVE ancestors AS (
      SELECT id, parent_folder_id FROM folders WHERE user_id = $1 AND id = $2
      UNION
      SELECT f.id, f.parent_folder_id FROM folders f JOIN ancestors a ON f.id = a.parent_folder_id WHERE f.user_id = $1
    ) SELECT id FROM ancestors
  `, [actor.userId, folderId])).rows;
}

function folderConflict(error: unknown): never {
  if (databaseCode(error) === "23505") throw new ServiceError(409, "A sibling folder already has this name.");
  throw error;
}

export async function createFolder(actor: Actor, input: z.infer<typeof folderInput>) {
  requireScope(actor, "write");
  try {
    return await transaction(async (client) => {
      await lockWorkspace(client, actor);
      await verifyFolder(client, actor, input.parentId);
      const ancestors = await ancestry(client, actor, input.parentId);
      if (ancestors.length >= MAX_DEPTH) throw new ServiceError(422, "The folder tree is too deep.");
      const count = await client.query<{ count: number }>("SELECT count(*)::int AS count FROM folders WHERE user_id = $1", [actor.userId]);
      if (count.rows[0].count >= 1000) throw new ServiceError(422, "The workspace has reached its 1,000-folder limit.");
      return (await client.query<Folder>(
        `INSERT INTO folders(user_id,parent_folder_id,name,position) VALUES ($1,$2,$3,$4) RETURNING ${fields}`,
        [actor.userId, input.parentId, input.name, input.position],
      )).rows[0];
    });
  } catch (error) {
    folderConflict(error);
  }
}

export async function renameFolder(actor: Actor, id: string, name: string) {
  requireScope(actor, "write");
  try {
    return required((await database().query<Folder>(
      `UPDATE folders SET name = $3, updated_at = now() WHERE user_id = $1 AND id = $2 RETURNING ${fields}`,
      [actor.userId, id, name],
    )).rows[0], "Folder");
  } catch (error) {
    folderConflict(error);
  }
}

export async function moveFolder(actor: Actor, id: string, parentId: string | null) {
  requireScope(actor, "write");
  try {
    return await transaction(async (client) => {
      await lockWorkspace(client, actor);
      await verifyFolder(client, actor, id);
      await verifyFolder(client, actor, parentId);
      const ancestors = await ancestry(client, actor, parentId);
      if (ancestors.some((folder) => folder.id === id)) throw new ServiceError(422, "A folder cannot move into itself or a descendant.");
      const { rows: [{ height }] } = await client.query<{ height: number }>(`
        WITH RECURSIVE descendants AS (
          SELECT id, 1 AS depth FROM folders WHERE user_id = $1 AND id = $2
          UNION ALL
          SELECT f.id, d.depth + 1 FROM folders f JOIN descendants d ON f.parent_folder_id = d.id WHERE f.user_id = $1
        ) SELECT max(depth) AS height FROM descendants
      `, [actor.userId, id]);
      if (height + ancestors.length > MAX_DEPTH) throw new ServiceError(422, "The folder tree would be too deep.");
      return (await client.query<Folder>(
        `UPDATE folders SET parent_folder_id = $3, updated_at = now()
         WHERE user_id = $1 AND id = $2 RETURNING ${fields}`, [actor.userId, id, parentId],
      )).rows[0];
    });
  } catch (error) {
    folderConflict(error);
  }
}

export async function deleteFolder(actor: Actor, id: string, confirmation: string) {
  requireScope(actor, "delete");
  try {
    return await transaction(async (client) => {
      await lockWorkspace(client, actor);
      const { rows: [folder] } = await client.query<Folder>(
        `SELECT ${fields} FROM folders WHERE user_id = $1 AND id = $2 FOR UPDATE`, [actor.userId, id],
      );
      if (required(folder, "Folder").name !== confirmation) throw new ServiceError(422, "Enter the current folder name to confirm deletion.");
      await client.query("DELETE FROM folders WHERE user_id = $1 AND id = $2", [actor.userId, id]);
      return { id };
    });
  } catch (error) {
    if (databaseCode(error) === "23503") throw new ServiceError(409, "Move or delete the contents before deleting this folder.");
    throw error;
  }
}
