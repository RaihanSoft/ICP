/** Applies the files in db/migrations that this database does not have yet. */
import { readdirSync, readFileSync } from "node:fs";
import { Client } from "pg";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Add it to .env.local first.");
  process.exit(1);
}
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("begin");
  await db.query("select pg_advisory_xact_lock(727401)");
  await db.query("create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await db.query("select name from public.schema_migrations")).rows.map((r) => r.name));
  const files = readdirSync("db/migrations").filter((f) => f.endsWith(".sql") && !done.has(f)).sort();
  for (const file of files) {
    await db.query(readFileSync(`db/migrations/${file}`, "utf8"));
    await db.query("insert into public.schema_migrations (name) values ($1)", [file]);
  }
  await db.query("commit");
  console.log(files.length ? `Applied: ${files.join(", ")}` : "The database is up to date.");
} finally {
  await db.end(); // an unfinished transaction is rolled back
}
