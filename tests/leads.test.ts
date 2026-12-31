import { describe, expect, it } from "vitest";
import { filterLeads, parseFilter, toCsv } from "@/lib/leads";
import type { Contact, Lead } from "@/lib/types";

const contact = (extra: Partial<Contact> = {}): Contact => ({
  category: "executive", full_name: "Zoë Tester", title: "CEO", email: "zoe@acme.test", email_status: "verified",
  linkedin_url: "https://www.linkedin.com/in/zoe", source: "test", ...extra,
});
const lead = (extra: Partial<Lead> = {}): Lead => ({
  id: "1", name: "Acme", website: "https://acme.test", domain: "acme.test", provider_id: null, linkedin_url: null,
  industry: "Construction Technology", employee_count: 1200, employee_range: null, revenue_usd: 2_500_000, revenue_range: null,
  location: "Austin, United States", source: "test", collected_at: "2026-12-29T10:00:00Z", contacts: [contact()], ...extra,
});

describe("CSV export", () => {
  it("writes one row per company, with missing data marked", () => {
    const csv = toCsv([lead()]);
    expect(csv.startsWith("\uFEFFCompany,Website,")).toBe(true);
    const [header, row] = csv.slice(1).trimEnd().split("\r\n");
    expect(header.split(",")).toHaveLength(19);
    expect(row).toContain('"1,200",$2.5M,"Austin, United States",Unavailable,Zoë Tester,CEO,zoe@acme.test,Verified');
    expect(row).toContain("Unavailable,Unavailable,Unavailable,Unavailable,Unavailable,test,2026-12-29");
  });

  it("escapes quotes and line breaks, and defuses formulas", () => {
    const csv = toCsv([lead({ name: '=HYPERLINK("http://x")', location: 'a "b"\nc' })]);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain('"a ""b""\nc"');
  });
});

describe("filters", () => {
  const leads = [
    lead(),
    lead({ id: "2", name: "Beta", contacts: [contact(), contact({ category: "marketing", full_name: "Mo", email: null, email_status: "unavailable" })] }),
    lead({ id: "3", name: "Gamma", contacts: [contact({ email_status: "catch_all" }), contact({ category: "marketing", email: "m@acme.test" })] }),
  ];
  const ids = (q: string) => filterLeads(leads, parseFilter(new URLSearchParams(q))).map((l) => l.id);
  it("matches every search word across company and contacts", () => {
    expect(ids("")).toEqual(["1", "2", "3"]);
    expect(ids("q=beta+mo")).toEqual(["2"]);
    expect(ids("q=beta+gamma")).toEqual([]);
  });
  it("filters by contact completeness", () => {
    expect(ids("contacts=both")).toEqual(["2", "3"]);
    expect(ids("contacts=missing")).toEqual(["1", "2"]);
    expect(ids("contacts=verified")).toEqual(["1", "2", "3"]);
    expect(ids("contacts=bogus")).toEqual(["1", "2", "3"]);
  });
});
