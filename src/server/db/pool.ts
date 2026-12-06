import { Pool, type PoolClient } from "pg";

const shared = globalThis as typeof globalThis & { lessonWorkspacePool?: Pool };

export function database() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing. See .env.example.");
  return shared.lessonWorkspacePool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 3000,
    statement_timeout: 15000,
  });
}

export async function closeDatabase() {
  const pool = shared.lessonWorkspacePool;
  shared.lessonWorkspacePool = undefined;
  await pool?.end();
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const value = await work(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
