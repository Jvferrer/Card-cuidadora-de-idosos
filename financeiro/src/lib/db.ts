import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const localDir = path.join(process.cwd(), ".data", "pglite");
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;
let postgresReady: Promise<void> | undefined;

async function migrationFiles(): Promise<string[]> {
  return (await readdir("migrations").catch(() => []))
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    postgresReady ??= migratePostgres(pool).catch((error: unknown) => {
      postgresReady = undefined;
      throw error;
    });
    await postgresReady;
    return (await pool.query(text, params)).rows as T[];
  }
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return (await (await local).query<T>(text, params)).rows;
}

async function migratePostgres(target: pg.Pool): Promise<void> {
  const files = await migrationFiles();
  if (files.length === 0) return;
  const client = await target.connect();
  try {
    await client.query("set lock_timeout = '60s'");
    await client.query("select pg_advisory_lock(7272742)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query("select name from schema_migrations")).rows.map(
        (row: { name: string }) => row.name,
      ),
    );
    for (const file of files.filter((name) => !done.has(name))) {
      await client.query("begin");
      try {
        await client.query(await readFile(`migrations/${file}`, "utf8"));
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.query("select pg_advisory_unlock(7272742)").catch(() => undefined);
    client.release();
  }
}

async function startLocal(): Promise<PGlite> {
  await mkdir(localDir, { recursive: true });
  const db = new PGlite(localDir);
  for (const file of await migrationFiles()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
