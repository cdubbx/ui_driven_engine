import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { transaction } from "./pool";

export async function migrate() {
  const directory = resolve(process.cwd(), "migrations");
  const files = (await readdir(directory)).filter((file) => /^\d+.*\.sql$/.test(file)).sort();
  return transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(381924710)");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const applied = new Set((await client.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map(({ name }) => name));
    const pending = files.filter((name) => !applied.has(name));
    for (const file of pending) {
      await client.query(await readFile(resolve(directory, file), "utf8"));
      await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [file]);
    }
    return pending;
  });
}
