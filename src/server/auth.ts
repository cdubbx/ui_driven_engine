import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import type { z } from "zod";
import { type AccessScope, type Credential, type User, credentialInput, loginInput, registerInput } from "./contracts";
import { database, transaction } from "./db/pool";
import { ServiceError, databaseCode, required } from "./errors";

export const COOKIE_NAME = "lesson_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 7;
const tokenPattern = "([A-Za-z0-9_-]{43})";
const userFields = 'id, email, display_name AS "displayName"';
const credentialFields = 'id, name, scopes, created_at AS "createdAt", expires_at AS "expiresAt", revoked_at AS "revokedAt"';
export type Actor = { userId: string; scopes: readonly AccessScope[] };
const browserScopes = ["read", "write", "delete"] as const;

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

async function createSession(client: PoolClient, userId: string) {
  const token = `ll_session_${randomBytes(32).toString("base64url")}`;
  await client.query("DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()", [userId]);
  await client.query("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES ($1, $2, now() + $3 * interval '1 second')",
    [digest(token), userId, SESSION_SECONDS]);
  return token;
}

export async function register(input: z.infer<typeof registerInput>) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(input.password, salt);
  try {
    return await transaction(async (client) => {
      const { rows: [user] } = await client.query<User>(
        `INSERT INTO users(email,password_hash,display_name) VALUES ($1,$2,$3) RETURNING ${userFields}`,
        [input.email, `scrypt$${salt}$${key.toString("hex")}`, input.displayName],
      );
      return { user, token: await createSession(client, user.id) };
    });
  } catch (error) {
    if (databaseCode(error) === "23505") throw new ServiceError(409, "An account already exists for that email.");
    throw error;
  }
}

export async function login(input: z.infer<typeof loginInput>) {
  const { rows: [row] } = await database().query<User & { password_hash: string }>(
    `SELECT ${userFields}, password_hash FROM users WHERE email = $1`, [input.email],
  );
  const [, salt, encoded] = (row?.password_hash ?? `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`).split("$");
  const valid = timingSafeEqual(await derive(input.password, salt), Buffer.from(encoded, "hex"));
  if (!row || !valid) throw new ServiceError(401, "Email or password is incorrect.");
  const { id, email, displayName } = row;
  const token = await transaction((client) => createSession(client, id));
  return { user: { id, email, displayName }, token };
}

export async function getSession(token: string | undefined) {
  if (!token || !new RegExp(`^ll_session_${tokenPattern}$`).test(token)) throw new ServiceError(401, "Sign in to continue.");
  const { rows: [user] } = await database().query<User>(
    `SELECT u.id, u.email, u.display_name AS "displayName" FROM sessions s
     JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()`, [digest(token)],
  );
  if (!user) throw new ServiceError(401, "Sign in to continue.");
  return { user, actor: { userId: user.id, scopes: browserScopes } satisfies Actor };
}

export async function logout(token: string | undefined) {
  if (token) await database().query("DELETE FROM sessions WHERE token_hash = $1", [digest(token)]);
}

export function requireScope(actor: Actor, scope: AccessScope) {
  if (!actor.scopes.includes(scope)) throw new ServiceError(403, `The credential needs the ${scope} scope.`);
}

export async function mcpActor(authorization: string | null): Promise<Actor> {
  const token = authorization?.match(new RegExp(`^Bearer (ll_mcp_${tokenPattern})$`, "i"))?.[1];
  if (!token) throw new ServiceError(401, "A workspace bearer credential is required.");
  const { rows: [actor] } = await database().query<Actor>(
    `SELECT user_id AS "userId", scopes FROM api_credentials
     WHERE credential_hash = $1 AND revoked_at IS NULL AND expires_at > now()`, [digest(token)],
  );
  if (!actor) throw new ServiceError(401, "The workspace credential is invalid or expired.");
  return actor;
}

export async function listCredentials(actor: Actor) {
  return (await database().query<Credential>(
    `SELECT ${credentialFields} FROM api_credentials WHERE user_id = $1 ORDER BY created_at DESC`, [actor.userId],
  )).rows;
}

export async function createCredential(actor: Actor, input: z.infer<typeof credentialInput>) {
  const token = `ll_mcp_${randomBytes(32).toString("base64url")}`;
  const { rows: [credential] } = await database().query<Credential>(
    `INSERT INTO api_credentials(user_id,name,credential_hash,scopes,expires_at)
     VALUES ($1,$2,$3,$4,now() + $5 * interval '1 day') RETURNING ${credentialFields}`,
    [actor.userId, input.name, digest(token), [...new Set(input.scopes)], input.expiresInDays],
  );
  return { credential, token };
}

export async function revokeCredential(actor: Actor, id: string) {
  const { rows: [credential] } = await database().query<Credential>(
    `UPDATE api_credentials SET revoked_at = COALESCE(revoked_at, now())
     WHERE user_id = $1 AND id = $2 RETURNING ${credentialFields}`, [actor.userId, id],
  );
  return required(credential, "Credential");
}
