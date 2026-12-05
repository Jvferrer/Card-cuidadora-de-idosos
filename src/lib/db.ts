import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const CONNECT_MS = 4000;
const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const localDir =
  process.env.PGLITE_DIR?.trim() || path.join(process.cwd(), ".data", "pglite");
let pool: pg.Pool | undefined;
let local: Promise<import("@electric-sql/pglite").PGlite> | undefined;
let migrating: Promise<void> | undefined;
let migrated = false;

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
    pool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: 3,
      connectionTimeoutMillis: CONNECT_MS,
      idleTimeoutMillis: 20_000,
      query_timeout: CONNECT_MS,
    });
    await ensureMigrated();
    return (await pool.query(text, params)).rows as T[];
  }
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return (await (await local).query<T>(text, params)).rows;
}

async function ensureMigrated(): Promise<void> {
  if (migrated) return;
  migrating ??= runMigrations().finally(() => {
    migrating = undefined;
  });
  await migrating;
}

async function runMigrations(): Promise<void> {
  if (!pool || migrated) return;
  const files = await migrationFiles();
  try {
    const rows = await pool.query<{ name: string }>("select name from schema_migrations");
    const done = new Set(rows.rows.map((row) => row.name));
    if (files.every((file) => done.has(file))) {
      migrated = true;
      return;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // A missing table is quick. A hung connection must not stack more waits.
    if (!/schema_migrations|does not exist|42P01/i.test(message)) {
      migrated = true;
      throw error;
    }
  }
  try {
    await migratePostgres();
  } catch (error) {
    console.error("migrate", error instanceof Error ? error.message : error);
  }
  migrated = true;
}

async function migratePostgres(): Promise<void> {
  const files = await migrationFiles();
  if (files.length === 0) return;
  // Use a dedicated client (unpooled when available). Session SET/advisory
  // locks fail on transaction poolers and would block every query.
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || databaseUrl,
    connectionTimeoutMillis: CONNECT_MS,
    query_timeout: CONNECT_MS,
  });
  await client.connect();
  try {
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
        await client.query(
          "insert into schema_migrations (name) values ($1) on conflict (name) do nothing",
          [file],
        );
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await Promise.race([
      client.end().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
  }
}

async function startLocal(): Promise<import("@electric-sql/pglite").PGlite> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = process.env.NODE_TEST_CONTEXT
    ? new PGlite()
    : await mkdir(localDir, { recursive: true }).then(() => new PGlite(localDir));
  for (const file of await migrationFiles()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
