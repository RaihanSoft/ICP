import "server-only";
import { Pool, types } from "pg";
import { z } from "zod";
import { env } from "./env";
import type { RunStore, SaveResult } from "./pipeline";
import type { Lead, Run, RunStatus, SavedSettings, Settings } from "./types";

// Match the types used in the app: numbers for bigint and numeric, ISO text for times.
types.setTypeParser(types.builtins.INT8, Number);
types.setTypeParser(types.builtins.NUMERIC, Number);
types.setTypeParser(types.builtins.TIMESTAMPTZ, (value) => new Date(value).toISOString());

// Kept on globalThis so that reloading in development does not open more pools.
const shared = globalThis as { leadgenPool?: Pool };

function pool(): Pool {
  if (!shared.leadgenPool) {
    shared.leadgenPool = new Pool({
      connectionString: env("DATABASE_URL"),
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 15_000,
    });
    shared.leadgenPool.on("error", (error) => console.error("Idle database connection failed:", error.message));
  }
  return shared.leadgenPool;
}

export async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

const SETTINGS_COLUMNS =
  "industry, keywords, employees_min, employees_max, revenue_min, revenue_max, locations, monthly_target, monthly_spend_limit_usd, auto_collect, confirmed_at";

export async function getSettings(): Promise<SavedSettings> {
  const [settings] = await query<SavedSettings>(`select ${SETTINGS_COLUMNS} from icp_settings`);
  return settings;
}

export async function saveSettings(s: Settings): Promise<void> {
  await query(
    `update icp_settings set industry = $1, keywords = $2, employees_min = $3, employees_max = $4, revenue_min = $5,
       revenue_max = $6, locations = $7, monthly_target = $8, monthly_spend_limit_usd = $9, auto_collect = $10,
       confirmed_at = now()`,
    [s.industry, s.keywords, s.employees_min, s.employees_max, s.revenue_min, s.revenue_max, s.locations,
      s.monthly_target, s.monthly_spend_limit_usd, s.auto_collect],
  );
}

export async function latestRun(): Promise<Run | null> {
  return (await query<Run>("select * from collection_runs order by created_at desc limit 1"))[0] ?? null;
}

/** Start a run. Null when one is already active, or this month's scheduled run exists. */
export async function createRun(settings: Settings, trigger: Run["trigger"], month?: string): Promise<Run | null> {
  const rows = await query<Run>(
    `insert into collection_runs (trigger, settings, requested_companies, schedule_month)
     values ($1, $2, $3, $4) on conflict do nothing returning *`,
    [trigger, JSON.stringify(settings), settings.monthly_target, month ?? null],
  );
  return rows[0] ?? null;
}

export async function hasScheduledRun(month: string): Promise<boolean> {
  return (await query("select 1 from collection_runs where schedule_month = $1", [month])).length > 0;
}

/** Provider spend since the start of this calendar month (UTC), in millionths of a dollar. */
export async function monthSpendMicro(): Promise<number> {
  const [{ spent }] = await query<{ spent: number }>(
    `select coalesce(sum(cost_micro), 0) as spent from collection_runs
     where created_at >= date_trunc('month', now(), 'UTC')`,
  );
  return spent;
}

export async function claimRun(leaseSeconds: number): Promise<Run | null> {
  return (await query<Run>("select * from claim_run($1)", [leaseSeconds]))[0] ?? null;
}

export async function renewLease(run: Run, leaseSeconds: number): Promise<void> {
  await query("select renew_lease($1, $2, $3)", [run.id, run.lease_token, leaseSeconds]);
}

export async function addUsage(run: Run, endpoint: string, costMicro: number): Promise<void> {
  await query("select add_usage($1, $2, $3)", [run.id, endpoint, Math.round(costMicro)]);
}

/** Give the run up: finished with a status, or null to let another worker carry on. */
export async function releaseRun(run: Run, end: { status: RunStatus; error: string | null } | null): Promise<void> {
  await query(
    `update collection_runs set lease_until = null, lease_token = null, status = coalesce($3, status), error = $4,
       completed_at = case when $3::text is null then null else now() end
     where id = $1 and lease_token = $2`,
    [run.id, run.lease_token, end?.status ?? null, end?.error ?? null],
  );
}

export function runStore(run: Run): RunStore {
  return {
    async known(candidates) {
      const rows = await query<{ domain: string; provider_id: string | null }>(
        "select domain, provider_id from companies where domain = any($1) or provider_id = any($2)",
        [candidates.map((c) => c.domain), candidates.flatMap((c) => c.provider_id ?? [])],
      );
      return new Set(rows.flatMap((r) => [r.domain, r.provider_id ?? []].flat()));
    },
    async save(company, contacts) {
      const [{ result }] = await query<{ result: SaveResult }>("select save_lead($1, $2, $3, $4) as result", [
        run.id, run.lease_token, JSON.stringify(company), JSON.stringify(contacts),
      ]);
      return result;
    },
    async saveProgress(progress) {
      await query("update collection_runs set progress = $3 where id = $1 and lease_token = $2", [
        run.id, run.lease_token, JSON.stringify(progress),
      ]);
    },
  };
}

const LEADS = `select c.*, (select coalesce(json_agg(p), '[]') from (
     select category, full_name, title, email, email_status, linkedin_url, source
     from contacts where company_id = c.id) p) as contacts
   from (select id, name, website, domain, provider_id, linkedin_url, industry, employee_count, employee_range,
     revenue_usd, revenue_range, location, source, collected_at from companies) c`;

export async function allLeads(): Promise<Lead[]> {
  return query<Lead>(`${LEADS} order by c.collected_at desc, c.id`);
}

export async function leadById(id: string): Promise<Lead | null> {
  if (!z.uuid().safeParse(id).success) return null;
  return (await query<Lead>(`${LEADS} where c.id = $1`, [id]))[0] ?? null;
}
