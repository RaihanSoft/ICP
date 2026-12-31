import type { Run } from "./types";

/** The part of a run the browser needs. Leaves out the lease and the page cursor. */
export function runSummary(run: Run) {
  const { examined = 0, already_collected = 0, not_relevant = 0, outside_filters = 0, no_contact = 0, warnings = [] } = run.progress;
  return {
    id: run.id, trigger: run.trigger, status: run.status, error: run.error,
    requested: run.requested_companies, companies: run.collected_companies, contacts: run.collected_contacts,
    skipped: { examined, already_collected, not_relevant, outside_filters, no_contact },
    warnings, cost_usd: Number(run.cost_micro) / 1e6, created_at: run.created_at, completed_at: run.completed_at,
  };
}
export type RunSummary = ReturnType<typeof runSummary>;
