import { Badge } from "@/components/ui/badge";
import type { RunSummary } from "@/lib/run-summary";
import { isActive } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS = {
  queued: ["Starting", "blue"], running: ["Collecting", "blue"], completed: ["Completed", "green"],
  partial: ["Finished with fewer companies", "amber"], failed: ["Failed", "red"],
} as const;
const SKIPPED: [keyof RunSummary["skipped"], string][] = [
  ["already_collected", "already collected"], ["not_relevant", "not construction technology"],
  ["outside_filters", "outside the size or revenue range"], ["no_contact", "without a senior contact"],
];

export function RunStatus({ run, offline }: { run: RunSummary | null; offline: boolean }) {
  if (!run) {
    return (
      <section className="rounded-xl border px-5 py-4" aria-label="Collection status">
        <h2 className="text-base font-semibold">No collections yet</h2>
        <p className="mt-1 text-sm text-muted-foreground">Check the ICP settings, then choose Generate Leads.</p>
      </section>
    );
  }
  const active = isActive(run);
  const [label, color] = STATUS[run.status];
  const skipped = SKIPPED.filter(([key]) => run.skipped[key] > 0).map(([key, text]) => `${run.skipped[key]} ${text}`);
  const started = new Date(run.created_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="grid gap-4" aria-label="Collection status">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">Latest collection</h2>
        <Badge role="status" variant={color}>
          {active && <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden />}
          {label}
        </Badge>
        <span className="text-[13px] text-muted-foreground" suppressHydrationWarning>
          {run.trigger === "scheduled" ? "Automatic" : "Manual"}, {started}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Figure label="Requested" value={run.requested} className="border-[#e3f1ff]" />
        <Figure label="Companies" value={run.companies} className="border-[#dcf7e5]" />
        <Figure label="Contacts" value={run.contacts} className="border-[#fcefd3]" />
        <Figure label="Cost" value={`$${run.cost_usd.toFixed(2)}`} className="border-[#fde4e4]" />
      </dl>
      {active && (
        <div role="progressbar" aria-label="Companies collected" aria-valuemin={0} aria-valuemax={run.requested} aria-valuenow={run.companies}
          className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-ring transition-[width]" style={{ width: `${(run.companies / run.requested) * 100}%` }} />
        </div>
      )}
      {offline && <p className="text-sm text-muted-foreground">Lost contact with the server. Still trying.</p>}
      {run.error && <p role="alert" className={cn("text-sm", run.status === "failed" ? "text-destructive" : "text-body")}>{run.error}</p>}
      {skipped.length > 0 && <p className="text-[13px] text-muted-foreground">Skipped: {skipped.join(", ")}.</p>}
      {run.warnings.length > 0 && (
        <details className="text-[13px] text-body">
          <summary className="cursor-pointer">Some provider calls failed, so results may be incomplete ({run.warnings.length})</summary>
          <ul className="mt-2 list-disc pl-5 text-muted-foreground">{run.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </details>
      )}
    </section>
  );
}

function Figure({ label, value, className }: { label: string; value: string | number; className: string }) {
  return (
    <div className={cn("flex h-16 flex-row-reverse items-center justify-end gap-2.5 rounded-xl border px-4 sm:px-5", className)}>
      <dt className="truncate text-[13px] font-medium text-muted-foreground">{label}</dt>
      <dd className="text-[26px] leading-[30px] font-semibold tracking-[-0.02em] tabular-nums">{value}</dd>
    </div>
  );
}
