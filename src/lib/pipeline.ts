import { isRelevant } from "./classify";
import { withinLimits } from "./normalize";
import {
  companyDetails, companyRevenue, findEmail, findPeople, findPeopleFallback, searchCompanies, verifyEmail,
  type Candidate, type Firmographics, type Person,
} from "./providers";
import { titleRank } from "./titles";
import { BudgetError, CallError, FatalError, OptedOutError, type Treg } from "./treg";
import type { Category, Company, Contact, Progress, RunStatus, Settings } from "./types";

export type SaveResult = "saved" | "duplicate" | "no_contacts" | "target_reached" | "lost_lease";

/** What the pipeline needs from the database, for the run it is working on. */
export type RunStore = {
  /** Which of these domains or provider ids are already collected. */
  known(candidates: Candidate[]): Promise<Set<string>>;
  save(company: Company, contacts: Contact[]): Promise<SaveResult>;
  saveProgress(progress: Progress): Promise<void>;
};

export type Outcome = { status: Extract<RunStatus, "completed" | "partial" | "failed"> | "paused"; error: string | null };

const MAX_PAGES = 100;
const MAX_WARNINGS = 20;
const CHUNK_SIZE = 10; // small enough that a low spending limit still yields leads
const SAVES_AT_ONCE = 4;
const CATEGORIES: Category[] = ["executive", "marketing"];

class LostLease extends Error {}

export async function collect(options: {
  treg: Treg;
  store: RunStore;
  settings: Settings;
  requested: number;
  collected: number;
  progress: Progress;
  /** Time at which to stop and let another worker carry on. */
  deadline: number;
}): Promise<Outcome> {
  const { treg, store, settings, requested, deadline } = options;
  const progress: Progress = { ...options.progress };
  let collected = options.collected;

  const count = (key: "examined" | "already_collected" | "not_relevant" | "outside_filters" | "no_contact", n = 1) => {
    progress[key] = (progress[key] ?? 0) + n;
  };
  const warn = (message: string) => {
    progress.warnings = [...new Set([...(progress.warnings ?? []), message])].slice(-MAX_WARNINGS);
  };
  /** Run an optional step. If its provider fails, note it and carry on without. */
  const attempt = async <T>(step: Promise<T>, fallback: T): Promise<T> => {
    try {
      return await step;
    } catch (error) {
      if (!(error instanceof CallError)) throw error;
      warn(error.message);
      return fallback;
    }
  };

  const finish = (error: string | null, broken = false): Outcome => {
    if (collected >= requested) return { status: "completed", error: null };
    return { status: broken && collected === 0 ? "failed" : "partial", error };
  };

  const enrich = async (person: Person, category: Category): Promise<Contact | null> => {
    let { email } = person;
    let status: Contact["email_status"] = "unverified";
    let rejected: string | null = null;
    try {
      if (email) {
        const result = await attempt(verifyEmail(treg, email), "unverified" as const);
        if (result === "invalid") {
          rejected = email;
          email = null;
        } else {
          status = result;
        }
      }
      if (!email) {
        const found = await attempt(findEmail(treg, person), null);
        if (found && found.email !== rejected) {
          const result = found.verdict ?? (await attempt(verifyEmail(treg, found.email), "unverified" as const));
          if (result !== "invalid") {
            email = found.email;
            status = result;
          }
        }
      }
    } catch (error) {
      if (error instanceof OptedOutError) return null;
      throw error;
    }
    if (!email && !person.linkedin_url) return null; // nothing to reach them by
    return {
      category,
      full_name: person.full_name,
      title: person.title,
      email,
      email_status: email ? status : "unavailable",
      linkedin_url: person.linkedin_url,
      source: person.source,
    };
  };

  /** Handle a few companies from firmographics to saved leads. */
  const processChunk = async (chunk: Candidate[]) => {
    const domains = chunk.map((c) => c.domain);
    const details = await attempt(companyDetails(treg, domains), new Map<string, Firmographics>());
    const unpriced = domains.filter((d) => !details.get(d)?.revenue_range);
    const revenue = unpriced.length
      ? await attempt(companyRevenue(treg, unpriced), new Map<string, number>())
      : new Map<string, number>();

    const companies: Company[] = [];
    for (const candidate of chunk) {
      const extra = details.get(candidate.domain);
      const company: Company = {
        name: candidate.name,
        website: `https://${candidate.domain}`,
        domain: candidate.domain,
        provider_id: candidate.provider_id,
        linkedin_url: candidate.linkedin_url ?? extra?.linkedin_url ?? null,
        industry: settings.industry,
        employee_count: candidate.employee_count,
        employee_range: extra?.employee_range ?? null,
        revenue_usd: revenue.get(candidate.domain) ?? null,
        revenue_range: extra?.revenue_range ?? null,
        location: candidate.location ?? extra?.location ?? null,
        source: ["Icypeas", extra && "GetLeads", revenue.has(candidate.domain) && "Apollo"].filter(Boolean).join(", "),
      };
      const fits =
        withinLimits(company.employee_count, company.employee_range, settings.employees_min, settings.employees_max) &&
        withinLimits(company.revenue_usd, company.revenue_range, settings.revenue_min, settings.revenue_max);
      if (fits) companies.push(company);
      else count("outside_filters");
    }
    if (companies.length === 0) return;

    const chosen = await choosePeople(companies.map((c) => c.domain));
    const withPeople = companies.filter((c) => chosen.has(c.domain));
    count("no_contact", companies.length - withPeople.length);

    // Never look up more emails than there are places left to fill.
    while (withPeople.length > 0 && collected < requested) {
      const group = withPeople.splice(0, Math.min(SAVES_AT_ONCE, requested - collected));
      const results = await Promise.allSettled(
        group.map(async (company) => {
          const picks = chosen.get(company.domain)!;
          const contacts = (
            await Promise.all([...picks].map(([category, person]) => enrich(person, category)))
          ).filter((c) => c !== null);
          if (contacts.length === 0) return count("no_contact");
          const result = await store.save(company, contacts);
          if (result === "saved") collected++;
          else if (result === "duplicate") count("already_collected");
          else if (result === "no_contacts") count("no_contact");
          else if (result === "lost_lease") throw new LostLease();
        }),
      );
      const failure = results.find((r) => r.status === "rejected");
      if (failure) throw failure.reason;
    }
  };

  /** The best-ranked person per company and category, never the same person twice. */
  const choosePeople = async (domains: string[]) => {
    const chosen = new Map<string, Map<Category, Person>>();
    const pick = (people: Person[], category: Category) => {
      const ranked = people
        .map((person) => ({ person, rank: titleRank(person.title, category) }))
        .filter((p): p is { person: Person; rank: number } => p.rank !== null && domains.includes(p.person.domain))
        .sort(
          (a, b) =>
            a.rank - b.rank ||
            Number(!!b.person.email) - Number(!!a.person.email) ||
            Number(!!b.person.linkedin_url) - Number(!!a.person.linkedin_url),
        );
      for (const { person } of ranked) {
        const picks = chosen.get(person.domain) ?? new Map<Category, Person>();
        const taken = [...picks.values()].some(
          (p) =>
            p.full_name.toLowerCase() === person.full_name.toLowerCase() ||
            (p.linkedin_url !== null && p.linkedin_url === person.linkedin_url),
        );
        if (picks.has(category) || taken) continue;
        chosen.set(person.domain, picks.set(category, person));
      }
    };
    const found = await Promise.all(CATEGORIES.map((c) => attempt(findPeople(treg, domains, c), [])));
    CATEGORIES.forEach((category, i) => pick(found[i], category));

    for (const category of CATEGORIES) {
      const missing = domains.filter((d) => !chosen.get(d)?.has(category));
      if (missing.length) pick(await attempt(findPeopleFallback(treg, missing, category), []), category);
    }
    return chosen;
  };

  try {
    while (collected < requested) {
      if ((progress.pages ?? 0) >= MAX_PAGES) return finish("Stopped after the maximum number of search pages.");
      const page = await searchCompanies(treg, settings, progress.cursor ?? null);

      const seen = new Set(progress.seen ?? []);
      const fresh = page.companies.filter((c) => !seen.has(c.domain) && seen.add(c.domain));
      const known = fresh.length ? await store.known(fresh) : new Set<string>();
      const isKnown = (c: Candidate) => known.has(c.domain) || (c.provider_id !== null && known.has(c.provider_id));
      const candidates = fresh.filter((c) => !isKnown(c));
      const relevant = candidates.filter((c) => isRelevant(c, settings.industry, settings.keywords));
      const skipped = fresh.filter((c) => !relevant.includes(c));
      count("already_collected", fresh.length - candidates.length);
      count("examined", candidates.length);
      count("not_relevant", candidates.length - relevant.length);
      progress.seen = [...(progress.seen ?? []), ...skipped.map((c) => c.domain)];

      while (relevant.length > 0 && collected < requested) {
        if (Date.now() >= deadline) {
          count("examined", -relevant.length); // counted again when the page is resumed
          await store.saveProgress(progress);
          return { status: "paused", error: null };
        }
        const size = Math.min(CHUNK_SIZE, Math.max(5, (requested - collected) * 2));
        const chunk = relevant.splice(0, size);
        await processChunk(chunk);
        progress.seen = [...progress.seen, ...chunk.map((c) => c.domain)];
        await store.saveProgress(progress);
      }
      if (collected >= requested) break;

      progress.pages = (progress.pages ?? 0) + 1;
      if (!page.next || page.next === progress.cursor) {
        await store.saveProgress(progress);
        return finish("No more companies match these filters. Widen the filters to find more.");
      }
      progress.cursor = page.next;
      progress.seen = [];
      await store.saveProgress(progress);
    }
    await store.saveProgress(progress);
    return finish(null);
  } catch (error) {
    if (error instanceof LostLease) return { status: "paused", error: null };
    if (error instanceof BudgetError || error instanceof FatalError || error instanceof CallError) {
      await store.saveProgress(progress);
      return finish(error.message, true);
    }
    throw error;
  }
}
