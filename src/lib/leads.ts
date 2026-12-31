import type { Category, Contact, Lead } from "./types";

export type LeadFilter = { q: string; contacts: "all" | "both" | "missing" | "verified" };

export const CONTACT_FILTERS: Record<LeadFilter["contacts"], string> = {
  all: "All companies",
  both: "Both contacts found",
  missing: "Missing a contact or email",
  verified: "Has a verified email",
};

export function parseFilter(params: URLSearchParams): LeadFilter {
  const contacts = params.get("contacts") ?? "all";
  return {
    q: params.get("q") ?? "",
    contacts: contacts in CONTACT_FILTERS ? (contacts as LeadFilter["contacts"]) : "all",
  };
}

export const contactOf = (lead: Lead, category: Category): Contact | undefined =>
  lead.contacts.find((c) => c.category === category);

export function filterLeads(leads: Lead[], { q, contacts }: LeadFilter): Lead[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return leads.filter((lead) => {
    const emails = lead.contacts.filter((c) => c.email);
    if (contacts === "both" && lead.contacts.length < 2) return false;
    if (contacts === "missing" && emails.length === 2) return false;
    if (contacts === "verified" && !emails.some((c) => c.email_status === "verified")) return false;
    if (words.length === 0) return true;
    const haystack = [
      lead.name, lead.domain, lead.location,
      ...lead.contacts.flatMap((c) => [c.full_name, c.title, c.email]),
    ].join(" ").toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

export const employees = (lead: Lead) =>
  lead.employee_count !== null ? lead.employee_count.toLocaleString("en-US") : lead.employee_range;

const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
export const revenue = (lead: Lead) =>
  lead.revenue_usd !== null ? compact.format(lead.revenue_usd) : lead.revenue_range;

export const EMAIL_STATUS_LABEL: Record<Contact["email_status"], string> = {
  verified: "Verified",
  catch_all: "Unconfirmed (catch-all domain)",
  unverified: "Unverified",
  unavailable: "Not found",
};

/** Quote for CSV, and stop spreadsheets from running a value as a formula. */
function cell(value: string | null | undefined): string {
  let out = value ?? "Unavailable";
  if (/^[=+\-@\t\r]/.test(out)) out = `'${out}`;
  return /[",\r\n]/.test(out) ? `"${out.replace(/"/g, '""')}"` : out;
}

export function toCsv(leads: Lead[]): string {
  const person = (label: string) => ["Name", "Title", "Email", "Email Status", "LinkedIn"].map((h) => `${label} ${h}`);
  const header = [
    "Company", "Website", "Industry", "Employees", "Annual Revenue (USD)", "Location", "Company LinkedIn",
    ...person("Executive"), ...person("Marketing"), "Data Source", "Collected On",
  ];
  const fields = (contact: Contact | undefined) => [
    contact?.full_name, contact?.title, contact?.email,
    contact ? EMAIL_STATUS_LABEL[contact.email_status] : undefined, contact?.linkedin_url,
  ];
  const lines = leads.map((lead) => [
    lead.name, lead.website, lead.industry, employees(lead), revenue(lead), lead.location, lead.linkedin_url,
    ...fields(contactOf(lead, "executive")), ...fields(contactOf(lead, "marketing")),
    lead.source, lead.collected_at.slice(0, 10),
  ]);
  // The byte order mark makes Excel read accented names as UTF-8.
  return "\uFEFF" + [header, ...lines].map((line) => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
