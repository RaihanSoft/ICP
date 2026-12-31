/**
 * A stand-in for Treg that answers in the documented response shapes.
 * Every company and person here is invented for tests.
 */
export type FakeOptions = {
  companies?: number;
  /** Override or fail an endpoint: return a Response, or undefined for the default answer. */
  override?: (id: string, body: any, call: number) => Response | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
};

const json = (body: unknown, micro = 0, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "x-treg-cost-micro": String(micro) } });

export function fakeTreg({ companies = 120, override }: FakeOptions = {}) {
  const calls: { id: string; body: any; url: URL }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const number = (domain: string) => Number(domain.match(/\d+/)?.[0] ?? 0);

  const handle = async (input: URL | RequestInfo, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const id = url.pathname.replace("/call/", "");
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ id, body, url });
    const special = override?.(id, body, calls.filter((c) => c.id === id).length);
    if (special) return special;

    switch (id) {
      case "icypeas.companies.search": {
        const start = Number(body.pagination.token ?? 0);
        const size = Math.min(body.pagination.size, Math.max(0, companies - start));
        const leads = Array.from({ length: size }, (_, i) => {
          const n = start + i + 1;
          const contractor = n % 5 === 0;
          return {
            name: `Testco ${n}`, urn: `urn:${n}`, url: `https://www.linkedin.com/company/testco-${n}/`,
            website: `https://www.testco${n}.com/home`, numberOfEmployees: 10 + n, address: "",
            industry: contractor ? "Construction" : "Software Development",
            description: contractor ? "Testco is a general contractor building homes." : "Construction management software for contractors.",
            specialties: [],
          };
        });
        return json({ success: true, total: companies, leads, pagination: { token: String(start + size), size } }, 19000);
      }
      case "getleadsio.companies.search":
        return json({
          ok: true,
          companies: body.filters.domains.filter((d: string) => number(d) % 2).map((d: string) => ({
            org_domain: d, employee_count_range: "11-50", org_revenue_range: "$1M-$10M", company_hq_city: "Austin", company_hq_country: "United States",
          })),
        }, 900 * body.filters.domains.length);
      case "apollo.companies.search":
        return json({ organizations: url.searchParams.getAll("q_organization_domains_list[]").map((d) => ({ primary_domain: d, organization_revenue: 2_500_000 })) }, 26000);
      case "getleadsio.people.search": {
        const marketing = body.filters.job_titles.includes("CMO");
        const contacts = body.filters.domains.flatMap((d: string) => {
          const n = number(d);
          if (marketing && n % 3 === 0) return []; // no marketing leader here
          if (n % 7 === 0) return []; // nobody at all
          const slug = `${marketing ? "mia" : "eve"}-${n}`;
          return [
            { full_name: `Junior ${n}`, current_title: marketing ? "Marketing Manager" : "Assistant to the CEO", company_domain: d, linkedin_url: `https://linkedin.com/in/jr-${slug}` },
            { full_name: `${marketing ? "Mia" : "Eve"} Test${n}`, current_title: marketing ? "VP of Marketing" : "CEO", company_domain: d,
              work_email: n % 2 ? `${slug}@${d}` : null, email_status: "VALID", linkedin_url: `https://linkedin.com/in/${slug}`, is_current_role: true },
          ];
        });
        return json({ ok: true, contacts }, 855 * contacts.length);
      }
      case "icypeas.people.search":
        return json({ success: true, total: 0, leads: [], pagination: {} });
      case "treg.people.email.verify":
        return json({ output: { valid: true, status: "valid" }, _treg: {} }, 750);
      case "treg.people.email.find": {
        const local = body.full_name.toLowerCase().replace(" ", ".");
        return json({ output: { email: `${local}@${body.domain}` }, _treg: { verification: { verdict: "valid" } } }, 5000);
      }
    }
    return json({ detail: "unknown endpoint" }, 0, 404);
  };
  return { fetch: handle as typeof fetch, calls };
}
