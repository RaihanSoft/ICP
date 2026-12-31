import { currentUser, unauthorized } from "@/lib/auth";
import { createRun, getSettings, latestRun } from "@/lib/db";
import { runSummary } from "@/lib/run-summary";
import { isActive, settingsSchema } from "@/lib/types";
import { workInBackground } from "@/lib/worker";

export const maxDuration = 300;

/** The latest run. Also restarts an active run whose worker stopped. */
export async function GET() {
  if (!(await currentUser())) return unauthorized();
  const run = await latestRun();
  if (run && isActive(run) && (!run.lease_until || new Date(run.lease_until) < new Date())) workInBackground();
  return Response.json(run && runSummary(run));
}

/** Start a run with the saved settings. */
export async function POST() {
  if (!(await currentUser())) return unauthorized();
  if (!process.env.TREG_TOKEN) {
    return Response.json({ error: "Lead collection is not set up yet: TREG_TOKEN is missing on the server." }, { status: 503 });
  }
  const run = await createRun(settingsSchema.parse(await getSettings()), "manual");
  if (!run) return Response.json({ error: "A collection is already running." }, { status: 409 });
  workInBackground();
  return Response.json(runSummary(run), { status: 202 });
}
