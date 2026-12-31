import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const migration = readFileSync("db/migrations/001_init.sql", "utf8");
let db: PGlite;
const one = async (sql: string, params: unknown[] = []) => (await db.query<any>(sql, params)).rows[0]; // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(async () => {
  db = new PGlite();
  await db.exec(migration);
}, 30_000);

const start = (requested = 2, month: string | null = null) =>
  one("insert into collection_runs (trigger, settings, requested_companies, schedule_month) values ('manual', '{}', $1, $2) returning *", [requested, month]);
const claim = () => one("select * from claim_run(60)");
const company = (n: number, extra = {}) => ({ name: `Co ${n}`, website: `https://co${n}.com`, domain: `co${n}.com`, provider_id: `urn:${n}`, source: "test", ...extra });
const contact = (n: number, category = "executive", extra = {}) => ({
  category, full_name: `P ${n}`, title: "CEO", email: `p${n}@co.com`, email_status: "verified", linkedin_url: `https://www.linkedin.com/in/p${n}`, source: "test", ...extra,
});
const save = async (run: { id: string; lease_token: string }, c: object, people: object[]) =>
  (await one("select save_lead($1, $2, $3, $4) as r", [run.id, run.lease_token, JSON.stringify(c), JSON.stringify(people)])).r;

describe("database rules", () => {
  it("allows one active run, and one scheduled run a month", async () => {
    const run = await start(2, "2027-01");
    await expect(start()).rejects.toThrow(/one_active_run/);
    await db.query("update collection_runs set status = 'completed' where id = $1", [run.id]);
    await expect(start(2, "2027-01")).rejects.toThrow(/schedule_month/);
    await start(2, "2027-02");
  });

  it("gives a run to one worker until the lease ends", async () => {
    await start();
    const first = await claim();
    expect(first.status).toBe("running");
    expect(await claim()).toBeUndefined();
    await db.exec("update collection_runs set lease_until = now() - interval '1 second'");
    const second = await claim();
    expect(second.attempts).toBe(2);
    expect(await save(first, company(1), [contact(1)])).toBe("lost_lease");
    expect((await one("select renew_lease($1, $2, 60) as r", [first.id, first.lease_token])).r).toBe(false);
    expect((await one("select renew_lease($1, $2, 60) as r", [second.id, second.lease_token])).r).toBe(true);
  });

  it("saves company and contacts together, counts them, and stops at the target", async () => {
    await start(2);
    const run = await claim();
    expect(await save(run, company(1), [contact(1), contact(2, "marketing")])).toBe("saved");
    expect(await save(run, company(1, { provider_id: null }), [contact(3)])).toBe("duplicate");
    expect(await save(run, company(9, { provider_id: "urn:1" }), [contact(3)])).toBe("duplicate");
    expect(await save(run, company(2), [contact(1)])).toBe("no_contacts"); // same person as company 1
    expect((await one("select count(*)::int as n from companies")).n).toBe(1);
    expect(await save(run, company(2), [contact(4, "executive", { email: null, email_status: "unavailable" })])).toBe("saved");
    expect(await save(run, company(3), [contact(5)])).toBe("target_reached");
    const row = await one("select * from collection_runs");
    expect([row.collected_companies, row.collected_contacts]).toEqual([2, 3]);
  });

  it("rejects contacts whose email and status disagree", async () => {
    await start();
    const run = await claim();
    await expect(save(run, company(1), [contact(1, "executive", { email: null })])).rejects.toThrow(/check/);
    expect((await one("select count(*)::int as n from companies")).n).toBe(0);
  });

  it("adds up usage per endpoint", async () => {
    const run = await start();
    for (const cost of [100, 250]) await db.query("select add_usage($1, 'a.b', $2)", [run.id, cost]);
    const row = await one("select * from collection_runs");
    expect(Number(row.cost_micro)).toBe(350);
    expect(row.usage).toEqual({ "a.b": { calls: 2, cost_micro: 350 } });
  });

});
