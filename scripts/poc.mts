/**
 * Live proof of concept: collects a few real companies through the production
 * pipeline, keeps them in memory, and reports quality and cost.
 *
 *   npm run poc -- --companies 10 --budget 1 --location "United States"
 *
 * Needs TREG_TOKEN in .env.local. Spends real Treg balance, never above --budget.
 */
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { collect } from "../src/lib/pipeline";
import { Treg } from "../src/lib/treg";
import type { Company, Contact, Progress, Settings } from "../src/lib/types";

const { values } = parseArgs({
  options: {
    companies: { type: "string", default: "10" },
    budget: { type: "string", default: "1" },
    location: { type: "string", multiple: true, default: [] },
  },
});
const token = process.env.TREG_TOKEN;
const requested = Number(values.companies);
const budget = Number(values.budget);
if (!token) {
  console.error("TREG_TOKEN is not set, so nothing was collected. Add it to .env.local first.");
  process.exit(1);
}
if (!(requested > 0 && budget > 0)) {
  console.error("--companies and --budget must be positive numbers.");
  process.exit(1);
}

const settings: Settings = {
  industry: "Construction Technology",
  keywords: ["construction software", "construction management software", "contech", "BIM software", "construction robotics"],
  employees_min: null, employees_max: null, revenue_min: null, revenue_max: null,
  locations: values.location, monthly_target: requested, monthly_spend_limit_usd: budget, auto_collect: false,
};

const saved: { company: Company; contacts: Contact[] }[] = [];
const usage: Record<string, { calls: number; usd: number }> = {};
let progress: Progress = {};

const outcome = await collect({
  settings, requested, collected: 0, progress, deadline: Date.now() + 10 * 60_000,
  treg: new Treg({
    token, baseUrl: process.env.TREG_BASE_URL || undefined, runId: randomUUID(), budgetMicro: budget * 1e6,
    onUsage: async (endpoint, micro) => {
      const entry = (usage[endpoint] ??= { calls: 0, usd: 0 });
      entry.calls++;
      entry.usd += micro / 1e6;
    },
  }),
  store: {
    known: async () => new Set(saved.map((s) => s.company.domain)),
    save: async (company, contacts) => {
      if (saved.some((s) => s.company.domain === company.domain)) return "duplicate";
      saved.push({ company, contacts });
      return "saved";
    },
    saveProgress: async (p) => { progress = p; },
  },
});

for (const { company, contacts } of saved) {
  console.log(`\n${company.name}  ${company.website}`);
  console.log(`  ${company.employee_count ?? company.employee_range ?? "size n/a"} employees | revenue ${company.revenue_usd ?? company.revenue_range ?? "n/a"} | ${company.location ?? "location n/a"}`);
  for (const c of contacts) console.log(`  ${c.category}: ${c.full_name}, ${c.title} | ${c.email ?? "no email"} (${c.email_status}) | ${c.linkedin_url ?? "no LinkedIn"}`);
}
const people = saved.flatMap((s) => s.contacts);
const total = Object.values(usage).reduce((sum, u) => sum + u.usd, 0);
const share = (n: number, of: number) => `${n}/${of}`;
console.log("\nOutcome:", outcome.status, outcome.error ?? "");
console.log("Companies:", share(saved.length, requested), "| contacts:", people.length);
console.log("Emails verified:", share(people.filter((p) => p.email_status === "verified").length, people.length));
console.log("LinkedIn found:", share(people.filter((p) => p.linkedin_url).length, people.length));
console.log("Candidates:", JSON.stringify({ ...progress, cursor: undefined, seen: undefined }));
console.table(usage);
console.log(`Cost: $${total.toFixed(4)}${saved.length ? ` ($${(total / saved.length).toFixed(4)} per company)` : ""}`);
