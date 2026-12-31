import { describe, expect, it } from "vitest";
import { collect, type RunStore, type SaveResult } from "@/lib/pipeline";
import { Treg } from "@/lib/treg";
import type { Company, Contact, Progress, Settings } from "@/lib/types";
import { fakeTreg, type FakeOptions } from "./fake-treg";

const base: Settings = {
  industry: "Construction Technology", keywords: ["construction software"], employees_min: null, employees_max: null,
  revenue_min: null, revenue_max: null, locations: [], monthly_target: 50, monthly_spend_limit_usd: 10, auto_collect: true,
};
type Saved = { company: Company; contacts: Contact[] };

function setup(options: FakeOptions & { settings?: Partial<Settings>; budgetUsd?: number; saved?: Saved[]; saveResult?: SaveResult } = {}) {
  const fake = fakeTreg(options);
  const saved = options.saved ?? [];
  let progress: Progress = {};
  let cost = 0;
  const store: RunStore = {
    known: async () => new Set(saved.map((s) => s.company.domain)),
    save: async (company, contacts) => {
      if (options.saveResult) return options.saveResult;
      if (saved.some((s) => s.company.domain === company.domain)) return "duplicate";
      saved.push({ company, contacts });
      return "saved";
    },
    saveProgress: async (p) => { progress = structuredClone(p); },
  };
  const run = (requested: number, extra: { collected?: number; deadline?: number; progress?: Progress } = {}) =>
    collect({
      treg: new Treg({
        token: "t", runId: "r", budgetMicro: (options.budgetUsd ?? 10) * 1e6, fetch: fake.fetch,
        sleep: async () => {}, onUsage: async (_, c) => { cost += c; },
      }),
      store, settings: { ...base, ...options.settings }, requested, collected: 0, progress: {}, deadline: Infinity, ...extra,
    });
  return { run, saved, calls: fake.calls, progress: () => progress, cost: () => cost };
}
const fail = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe("collection pipeline", () => {
  it("collects exactly the requested number of relevant companies with senior contacts", async () => {
    const t = setup();
    expect(await t.run(50)).toEqual({ status: "completed", error: null });
    expect(t.saved).toHaveLength(50);
    expect(new Set(t.saved.map((s) => s.company.domain)).size).toBe(50);
    for (const { company, contacts } of t.saved) {
      expect(Number(company.domain.match(/\d+/)![0]) % 5).not.toBe(0); // contractors are left out
      expect(contacts.length).toBeGreaterThan(0);
      for (const c of contacts) {
        expect(["CEO", "VP of Marketing"]).toContain(c.title);
        expect(c.email).toMatch(new RegExp(`@${company.domain}$`));
        expect(c.email_status).toBe("verified");
      }
    }
    expect(t.cost() / 1e6).toBeLessThan(2);
  });

  it("does not spend on emails for companies beyond the target", async () => {
    const t = setup();
    await t.run(3);
    expect(t.saved).toHaveLength(3);
    const emailCalls = t.calls.filter((c) => c.id.startsWith("treg.people.email")).length;
    expect(emailCalls).toBeLessThanOrEqual(6);
  });

  it("skips companies collected before without paying for them again", async () => {
    const first = setup();
    await first.run(20);
    const old = new Set(first.saved.map((s) => s.company.domain));
    const second = setup({ saved: first.saved });
    await second.run(20);
    expect(first.saved).toHaveLength(40);
    const asked = second.calls.filter((c) => c.id.startsWith("getleadsio")).flatMap((c) => c.body.filters.domains);
    expect(asked.some((d: string) => old.has(d))).toBe(false);
  });

  it("returns the real number when companies run out", async () => {
    const t = setup({ companies: 12 });
    const outcome = await t.run(50);
    expect(outcome.status).toBe("partial");
    expect(outcome.error).toMatch(/No more companies/);
    expect(t.saved.length).toBe(9); // 12 less two contractors and one with no contacts
  });

  it("sends the filters, and leaves unset ones out", async () => {
    const t = setup({ companies: 5, settings: { employees_min: 11, employees_max: 200, revenue_min: 1e6, locations: ["United States", "Paris, France"] } });
    await t.run(1);
    expect(t.calls[0].body.query).toEqual({
      keyword: { include: ["Construction Technology", "construction software"] },
      location: { include: ["US", "Paris, France"] }, headcount: { ">=": 11, "<=": 200 }, revenue: { ">=": 1e6 },
    });
    const open = setup({ companies: 5 });
    await open.run(1);
    expect(Object.keys(open.calls[0].body.query)).toEqual(["keyword"]);
  });

  it("drops companies the provider returns outside the limits", async () => {
    const t = setup({ companies: 50, settings: { employees_max: 20, revenue_min: 2e6 } });
    await t.run(50);
    expect(t.saved.length).toBeGreaterThan(0);
    expect(t.saved.every((s) => s.company.employee_count! <= 20)).toBe(true);
    expect(t.progress().outside_filters).toBeGreaterThan(0);
  });

  it("keeps going when an optional provider is down, and says so", async () => {
    const t = setup({ override: (id) => (id === "apollo.companies.search" ? fail(503) : undefined) });
    expect((await t.run(5)).status).toBe("completed");
    expect(t.progress().warnings!.join()).toContain("apollo.companies.search");
    expect(t.saved.some((s) => s.company.revenue_usd === null && s.company.revenue_range === null)).toBe(true);
  });

  it("uses the second people source when the first has nobody", async () => {
    const t = setup({
      companies: 5,
      override: (id, body) => {
        if (id === "getleadsio.people.search") return fail(200, { ok: true, contacts: [] });
        if (id === "icypeas.people.search" && body.query.currentJobTitle.include.includes("CEO"))
          return fail(200, { leads: [{ firstname: "Zed", lastname: "Test", lastJobTitle: "Founder", lastCompanyWebsite: "https://testco1.com", profileUrl: "https://www.linkedin.com/in/zed" }] });
      },
    });
    await t.run(5);
    expect(t.saved).toHaveLength(1);
    expect(t.saved[0].contacts).toMatchObject([{ full_name: "Zed Test", source: "Icypeas", category: "executive" }]);
  });

  it("replaces an invalid email, and never invents one", async () => {
    const t = setup({
      companies: 1,
      override: (id) => {
        if (id === "treg.people.email.verify") return fail(200, { output: { valid: false, status: "invalid" } });
        if (id === "treg.people.email.find") return fail(200, { output: { email: null }, _treg: {} });
      },
    });
    await t.run(1);
    expect(t.saved[0].contacts.every((c) => c.email === null && c.email_status === "unavailable" && c.linkedin_url)).toBe(true);
  });

  it("marks catch-all and unchecked addresses as unconfirmed", async () => {
    const t = setup({
      companies: 1,
      override: (id, _body, call) =>
        id !== "treg.people.email.verify" ? undefined : call === 1 ? fail(200, { output: { valid: false, status: "accept_all" } }) : fail(500),
    });
    await t.run(1);
    expect(t.saved[0].contacts.map((c) => c.email_status).sort()).toEqual(["catch_all", "unverified"]);
  });

  it("drops people who opted out", async () => {
    const t = setup({ companies: 1, override: (id) => (id === "treg.people.email.verify" ? fail(451) : undefined) });
    await t.run(1);
    expect(t.saved).toHaveLength(0);
    expect(t.progress().no_contact).toBe(1);
  });

  it("stops at the spending limit and keeps what it has", async () => {
    const t = setup({ budgetUsd: 0.5 });
    const outcome = await t.run(50);
    expect(outcome.status).toBe("partial");
    expect(outcome.error).toMatch(/spending limit/);
    expect(t.saved.length).toBeGreaterThan(0);
    expect(t.cost()).toBeLessThanOrEqual(500_000);
  });

  it("fails clearly on a bad token, and on a malformed search answer", async () => {
    const bad = setup({ override: () => fail(401, { detail: "invalid token" }, { "x-treg-error": "1" }) });
    expect(await bad.run(5)).toEqual({ status: "failed", error: "Treg rejected TREG_TOKEN. Check the key." });
    const odd = setup({ override: () => fail(200, { success: false, validationErrors: [] }) });
    expect((await odd.run(5)).status).toBe("failed");
    expect(odd.calls).toHaveLength(1);
  });

  it("pauses at the deadline and resumes without repeating work", async () => {
    const t = setup();
    expect((await t.run(50, { deadline: 0 })).status).toBe("paused");
    expect(t.saved).toHaveLength(0);
    let ticks = 0;
    const realNow = Date.now;
    Date.now = () => ++ticks; // each check is one tick, so this stops after two chunks
    try {
      expect((await t.run(50, { deadline: 3, progress: t.progress() })).status).toBe("paused");
    } finally {
      Date.now = realNow;
    }
    const partial = t.saved.length;
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(50);
    expect((await t.run(50, { collected: partial, progress: t.progress() })).status).toBe("completed");
    expect(t.saved).toHaveLength(50);
    const asked = t.calls.filter((c) => c.id === "getleadsio.companies.search").flatMap((c) => c.body.filters.domains);
    expect(new Set(asked).size).toBe(asked.length);
  });

  it("stops quietly when another worker has taken over", async () => {
    const t = setup({ saveResult: "lost_lease" });
    expect((await t.run(5)).status).toBe("paused");
  });
});
