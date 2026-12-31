/** Manage who can sign in: npm run user -- add ana@example.com | remove ana@example.com | list */
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { Client } from "pg";
import { hashPassword, MIN_PASSWORD } from "../src/lib/session";

const [action, address] = process.argv.slice(2);
const email = address?.trim().toLowerCase();
const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};
if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set. Add it to .env.local first.");
if (!["add", "remove", "list"].includes(action) || (action !== "list" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? "")))
  fail("Usage: npm run user -- add <email> | remove <email> | list");

let hash = "";
if (action === "add") {
  process.stdout.write(`Password for ${email} (at least ${MIN_PASSWORD} characters, not shown): `);
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const prompt = createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY });
  const password = await prompt.question("");
  prompt.close();
  console.log();
  if (password.length < MIN_PASSWORD) fail(`Use at least ${MIN_PASSWORD} characters. Nothing was changed.`);
  hash = await hashPassword(password);
}

const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
if (action === "add") {
  await db.query(
    `insert into public.users (email, password_hash) values ($1, $2)
     on conflict (email) do update set password_hash = excluded.password_hash, failed_attempts = 0, locked_until = null`,
    [email, hash],
  );
  console.log(`${email} can sign in with this password.`);
} else if (action === "remove") {
  const { rowCount } = await db.query("delete from public.users where email = $1", [email]);
  console.log(rowCount ? `${email} was removed.` : `${email} was not a user.`);
} else {
  const { rows } = await db.query("select email from public.users order by email");
  console.log(rows.length ? rows.map((r) => r.email).join("\n") : "No users yet.");
}
await db.end();
