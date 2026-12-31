import { timingSafeEqual } from "node:crypto";
import { createRun, getSettings, hasScheduledRun, latestRun } from "@/lib/db";
import { isActive, settingsSchema } from "@/lib/types";
import { workInBackground } from "@/lib/worker";

export const maxDuration = 300;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Called daily by the scheduler, and by a worker handing its run over.
 * Resumes an interrupted run, or starts this month's run if it has not happened yet.
 */
export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const run = await latestRun();
  if (run && isActive(run)) {
    workInBackground();
    return Response.json({ action: "resumed" });
  }

  const saved = await getSettings();
  const month = new Date().toISOString().slice(0, 7);
  if (!saved.auto_collect || !saved.confirmed_at || !process.env.TREG_TOKEN || (await hasScheduledRun(month))) {
    return Response.json({ action: "none" });
  }
  if (!(await createRun(settingsSchema.parse(saved), "scheduled", month))) return Response.json({ action: "none" });
  workInBackground();
  return Response.json({ action: "started" });
}
