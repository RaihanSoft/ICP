import { z } from "zod";
import { companyDomain, businessEmail, linkedinUrl, positive, registrableDomain, searchLocation, text } from "./normalize";
import { SEARCH_TITLES } from "./titles";
import { CallError, type Treg } from "./treg";
import type { Category, EmailStatus, Settings } from "./types";

// Request and response shapes come from the Treg catalog (treg.to/catalog/endpoints/<id>)
// and each provider's own reference. See docs/api-research.md.

const row = z.record(z.string(), z.unknown());

function rows(answer: unknown, key: string, endpoint: string): Record<string, unknown>[] {
  const parsed = z.object({ [key]: z.array(row) }).safeParse(answer);
  if (!parsed.success) throw new CallError(`${endpoint}: unexpected answer`);
  return parsed.data[key] as Record<string, unknown>[];
}

export const PAGE_SIZE = 50; // Icypeas bills one credit per started 50 rows

export type Candidate = {
  name: string;
  domain: string;
  provider_id: string | null;
  linkedin_url: string | null;
  description: string | null;
  industry: string | null;
  specialties: string[];
  employee_count: number | null;
  location: string | null;
};

const bounds = (min: number | null, max: number | null) =>
  min === null && max === null
    ? undefined
    : { ...(min !== null && { ">=": min }), ...(max !== null && { "<=": max }) };

export async function searchCompanies(treg: Treg, settings: Settings, cursor: string | null) {
  const id = "icypeas.companies.search";
  const answer = await treg.call({
    id,
    maxCostUsd: 0.025,
    body: {
      query: {
        keyword: { include: [...new Set([settings.industry, ...settings.keywords])] },
        location: settings.locations.length ? { include: settings.locations.map(searchLocation) } : undefined,
        headcount: bounds(settings.employees_min, settings.employees_max),
        revenue: bounds(settings.revenue_min, settings.revenue_max),
      },
      pagination: { size: PAGE_SIZE, ...(cursor && { token: cursor }) },
    },
  });
  const leads = rows(answer, "leads", id);
  const next = z.object({ pagination: z.object({ token: z.string().min(1) }) }).safeParse(answer);

  const companies: Candidate[] = [];
  for (const lead of leads) {
    const domain = companyDomain(lead.website);
    const name = text(lead.name);
    if (!domain || !name) continue;
    companies.push({
      name,
      domain,
      provider_id: text(lead.urn),
      linkedin_url: linkedinUrl(lead.url, "company"),
      description: text(lead.description),
      industry: text(lead.industry),
      specialties: Array.isArray(lead.specialties) ? lead.specialties.filter((s) => typeof s === "string") : [],
      employee_count: positive(lead.numberOfEmployees),
      location: text(lead.address),
    });
  }
  return {
    companies,
    found: leads.length,
    next: leads.length === PAGE_SIZE && next.success ? next.data.pagination.token : null,
  };
}

export type Firmographics = {
  employee_range: string | null;
  revenue_range: string | null;
  revenue_usd: number | null;
  location: string | null;
  linkedin_url: string | null;
};

/** Revenue band, size band and headquarters from GetLeads. */
export async function companyDetails(treg: Treg, domains: string[]): Promise<Map<string, Firmographics>> {
  const id = "getleadsio.companies.search";
  const limit = domains.length * 2; // a domain can have more than one company page
  const answer = await treg.call({ id, maxCostUsd: limit * 0.0012, body: { filters: { domains }, limit } });
  const found = new Map<string, Firmographics>();
  for (const item of rows(answer, "companies", id)) {
    const domain = registrableDomain(item.org_domain ?? item.company_domain);
    if (!domain || !domains.includes(domain)) continue;
    const details: Firmographics = {
      employee_range: text(item.employee_count_range),
      revenue_range: text(item.org_revenue_range ?? item.revenue_range),
      revenue_usd: null,
      location: [text(item.company_hq_city), text(item.company_hq_country)].filter(Boolean).join(", ") || null,
      linkedin_url: linkedinUrl(item.current_company_linkedin_url ?? item.company_linkedin_url, "company"),
    };
    const known = found.get(domain);
    if (!known || (!known.revenue_range && details.revenue_range)) found.set(domain, details);
  }
  return found;
}

/** Revenue figures from Apollo. One flat charge for up to 100 companies. */
export async function companyRevenue(treg: Treg, domains: string[]): Promise<Map<string, number>> {
  const id = "apollo.companies.search";
  const answer = await treg.call({
    id,
    maxCostUsd: 0.03,
    query: [
      ...domains.slice(0, 100).map((d): [string, string] => ["q_organization_domains_list[]", d]),
      ["per_page", "100"],
    ],
  });
  const found = new Map<string, number>();
  for (const item of rows(answer, "organizations", id)) {
    const domain = registrableDomain(item.primary_domain ?? item.website_url);
    const revenue = positive(item.organization_revenue);
    if (domain && revenue && domains.includes(domain)) found.set(domain, revenue);
  }
  return found;
}

export type Person = {
  domain: string;
  full_name: string;
  title: string;
  email: string | null;
  linkedin_url: string | null;
  source: string;
};

const PEOPLE_PER_COMPANY = 6;

/** People at these companies whose title fits the category, from GetLeads. */
export async function findPeople(treg: Treg, domains: string[], category: Category): Promise<Person[]> {
  const id = "getleadsio.people.search";
  const limit = domains.length * PEOPLE_PER_COMPANY;
  const answer = await treg.call({
    id,
    maxCostUsd: limit * 0.0012,
    body: {
      filters: { domains, job_titles: SEARCH_TITLES[category] },
      columns: [
        "full_name", "current_title", "work_email", "email_status", "linkedin_url",
        "company_name", "company_domain", "is_current_role",
      ],
      max_per_company: PEOPLE_PER_COMPANY,
      limit,
    },
  });
  const people: Person[] = [];
  for (const item of rows(answer, "contacts", id)) {
    const domain = registrableDomain(item.company_domain ?? item.org_domain);
    const full_name = text(item.full_name);
    const title = text(item.current_title);
    if (!domain || !full_name || !title || item.is_current_role === false) continue;
    people.push({
      domain,
      full_name,
      title,
      email: businessEmail(item.work_email, domain),
      linkedin_url: linkedinUrl(item.linkedin_url, "in"),
      source: "GetLeads",
    });
  }
  return people;
}

/** The same search on Icypeas, for companies GetLeads has nobody for. No emails. */
export async function findPeopleFallback(treg: Treg, domains: string[], category: Category): Promise<Person[]> {
  const id = "icypeas.people.search";
  const answer = await treg.call({
    id,
    maxCostUsd: 0.025,
    body: {
      query: {
        currentCompanyWebsite: { include: domains },
        currentJobTitle: { include: SEARCH_TITLES[category] },
      },
      pagination: { size: PAGE_SIZE },
    },
  });
  const people: Person[] = [];
  for (const item of rows(answer, "leads", id)) {
    const domain = registrableDomain(item.lastCompanyWebsite);
    const full_name = text([item.firstname, item.lastname].filter((part) => typeof part === "string").join(" "));
    const title = text(item.lastJobTitle);
    if (!domain || !full_name || !title) continue;
    people.push({
      domain,
      full_name,
      title,
      email: null,
      linkedin_url: linkedinUrl(item.profileUrl, "in"),
      source: "Icypeas",
    });
  }
  return people;
}

export type Verdict = Exclude<EmailStatus, "unavailable"> | "invalid";

function verdict(word: unknown): Verdict {
  const value = typeof word === "string" ? word.toLowerCase().replace(/[^a-z]/g, "") : "";
  if (["valid", "deliverable", "safe", "ok"].includes(value)) return "verified";
  if (["invalid", "undeliverable", "disposable", "spamtrap"].includes(value)) return "invalid";
  if (["catchall", "acceptall"].includes(value)) return "catch_all";
  return "unverified";
}

const verifyAnswer = z.object({
  output: z.object({ valid: z.boolean().nullish(), status: z.string().nullish() }).nullish(),
});

export async function verifyEmail(treg: Treg, email: string): Promise<Verdict> {
  const id = "treg.people.email.verify";
  const parsed = verifyAnswer.safeParse(await treg.call({ id, maxCostUsd: 0.015, body: { email } }));
  if (!parsed.success) throw new CallError(`${id}: unexpected answer`);
  return verdict(parsed.data.output?.status);
}

const findAnswer = z.object({
  output: z.object({ email: z.string().nullish() }).nullish(),
  _treg: z
    .object({ verification: z.object({ verdict: z.string().nullish() }).nullish() })
    .nullish(),
});

/** Look up a work email. The default (Pro) route checks the address before returning it. */
export async function findEmail(
  treg: Treg,
  person: Pick<Person, "domain" | "full_name" | "linkedin_url">,
): Promise<{ email: string; verdict: Verdict | null } | null> {
  const id = "treg.people.email.find";
  const parsed = findAnswer.safeParse(
    await treg.call({
      id,
      maxCostUsd: 0.05,
      headers: { "X-Treg-Route-Domain-Match": "strict" },
      body: {
        domain: person.domain,
        full_name: person.full_name,
        ...(person.linkedin_url && { linkedin_url: person.linkedin_url }),
      },
    }),
  );
  if (!parsed.success) throw new CallError(`${id}: unexpected answer`);
  const email = businessEmail(parsed.data.output?.email, person.domain);
  if (!email) return null;
  const word = parsed.data._treg?.verification?.verdict;
  return { email, verdict: word ? verdict(word) : null };
}
