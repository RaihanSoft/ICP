import "server-only";
import { after } from "next/server";
import { addUsage, claimRun, getSettings, monthSpendMicro, releaseRun, renewLease, runStore } from "./db";
import { env } from "./env";
import { collect } from "./pipeline";
import { Treg } from "./treg";
import type { Run } from "./types";

const LEASE_SECONDS = 120;
const WORK_MS = 180_000; // leaves room in the 300-second limit for the step in progress
const MAX_ATTEMPTS = 40;

/** Work on the active run once the response is sent, unless a live worker already is. */
export function workInBackground() {
  after(async () => {
    try {
      const run = await claimRun(LEASE_SECONDS);
      if (run) await work(run);
    } catch (error) {
      console.error("Collection worker failed:", error instanceof Error ? error.message : "unknown error");
    }
  });
}

async function work(run: Run) {
  if (run.attempts > MAX_ATTEMPTS) {
    return releaseRun(run, { status: run.collected_companies ? "partial" : "failed", error: "Stopped after too many restarts." });
  }
  const heartbeat = setInterval(() => void renewLease(run, LEASE_SECONDS).catch(() => {}), 30_000);
  let paused = false;
  try {
    // The limit is read live, so lowering it also affects a run in progress.
    const [{ monthly_spend_limit_usd }, spent] = await Promise.all([getSettings(), monthSpendMicro()]);
    const treg = new Treg({
      token: env("TREG_TOKEN"),
      baseUrl: process.env.TREG_BASE_URL || undefined,
      runId: run.id,
      budgetMicro: Math.round(Number(monthly_spend_limit_usd) * 1e6) - spent,
      onUsage: (endpoint, cost) => addUsage(run, endpoint, cost),
    });
    const outcome = await collect({
      treg,
      store: runStore(run),
      settings: run.settings,
      requested: run.requested_companies,
      collected: run.collected_companies,
      progress: run.progress,
      deadline: Date.now() + WORK_MS,
    });
    paused = outcome.status === "paused";
    await releaseRun(run, outcome.status === "paused" ? null : { status: outcome.status, error: outcome.error });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    console.error("Collection run failed:", message);
    await releaseRun(run, { status: run.collected_companies ? "partial" : "failed", error: message });
  } finally {
    clearInterval(heartbeat);
  }
  if (paused) await continueElsewhere();
}

/** Ask for a fresh request to carry on, because this one is near its time limit. */
async function continueElsewhere() {
  const host = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (!host || !process.env.CRON_SECRET) return; // the open page or the daily job resumes it
  await fetch(new URL("/api/cron/collect", host), {
    headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => console.error("Could not hand the run over. It resumes from the page or the daily job."));
}
