import { describe, expect, it } from "vitest";
import { isRelevant } from "@/lib/classify";
import { businessEmail, companyDomain, linkedinUrl, parseRange, searchLocation, withinLimits } from "@/lib/normalize";
import { titleRank } from "@/lib/titles";
import { settingsSchema } from "@/lib/types";

describe("domains, emails and profile links", () => {
  it.each([
    ["https://www.Acme.com/about?x=1", "acme.com"],
    ["app.acme.co.uk", "acme.co.uk"],
    ["https://buy.stripe.com/abc", null],
    ["https://linkedin.com/company/acme", null],
    ["", null], [null, null], ["not a site", null], ["http://10.0.0.1", null],
  ])("companyDomain(%s) is %s", (input, expected) => expect(companyDomain(input)).toBe(expected));

  it.each([
    ["Jane@Acme.com", "jane@acme.com"],
    ["jane@mail.acme.com", "jane@mail.acme.com"],
    ["jane@gmail.com", null], ["jane@other.com", null], ["jane@", null], ["j***@acme.com ,x@acme.com", null],
  ])("businessEmail(%s) is %s", (input, expected) => expect(businessEmail(input, "acme.com")).toBe(expected));

  it("canonicalises LinkedIn URLs and rejects the wrong kind", () => {
    expect(linkedinUrl("http://uk.linkedin.com/in/Jane-Doe/?x=1", "in")).toBe("https://www.linkedin.com/in/jane-doe");
    expect(linkedinUrl("https://www.linkedin.com/company/acme", "in")).toBeNull();
    expect(linkedinUrl("https://evil.com/linkedin.com/in/jane", "in")).toBeNull();
  });

  it.each([
    ["United States", "US"], ["usa", "US"], ["UK", "GB"], ["United Kingdom", "GB"], ["Germany", "DE"],
    ["France", "FR"], ["Canada", "CA"], ["Australia", "AU"], ["Netherlands", "NL"], ["Bangladesh", "BD"],
    ["Russia", "RU"], ["Vietnam", "VN"], ["Yemen", "YE"], ["Serbia", "RS"], ["Georgia", "Georgia"], ["Austin, Texas", "Austin, Texas"],
  ])("searchLocation(%s) is %s", (input, expected) => expect(searchLocation(input)).toBe(expected));
});

describe("size and revenue limits", () => {
  it.each([
    ["$10M to <$50M", 10e6, 50e6], ["$10M-$50M", 10e6, 50e6], ["<$1M", 0, 1e6], ["$1B+", 1e9, Infinity],
    ["11 to 50", 11, 50], ["10001+", 10001, Infinity], ["1,001-5,000", 1001, 5000],
  ])("parses %s", (label, min, max) => expect(parseRange(label)).toEqual({ min, max }));

  it("rejects only known values outside the limits", () => {
    expect(withinLimits(40, null, 50, null)).toBe(false);
    expect(withinLimits(50, "11-50", 50, 200)).toBe(true);
    expect(withinLimits(null, "11-50", 51, null)).toBe(false);
    expect(withinLimits(null, "11-50", 30, null)).toBe(true);
    expect(withinLimits(null, null, 50, 100)).toBe(true);
    expect(withinLimits(500, null, null, null)).toBe(true);
  });
});

describe("titles", () => {
  it.each([
    ["CEO", 0], ["Co-Founder & CEO", 0], ["President and Chief Executive Officer", 0], ["C.E.O.", 0],
    ["Founder", 1], ["Founder & Chairman", 1], ["Co-Founder", 2], ["Cofounder, CTO", 2],
    ["Executive Assistant to the CEO", null], ["Former CEO", null], ["Founding Engineer", null], ["CTO", null],
    ["Chief of Staff, Office of the CEO", null], ["Sales Manager", null],
  ])("executive %s ranks %s", (title, rank) => expect(titleRank(title, "executive")).toBe(rank));

  it.each([
    ["CMO", 0], ["Chief Marketing Officer", 0], ["Chief Sales and Marketing Officer", 0], ["VP, Marketing", 1],
    ["V.P. of Marketing", 1], ["Senior Vice President, Product Marketing", 1], ["SVP Global Marketing", 1],
    ["Head of Marketing", 2], ["Marketing Director", 3], ["Head of Growth", 4], ["VP of Growth", 5],
    ["Director of Marketing", 6], ["Director, Product Marketing", 6], ["Director of Growth", 7],
    ["Marketing Manager", null], ["Marketing Coordinator", null], ["Associate Director of Marketing", null],
    ["Assistant to the VP Marketing", null], ["Growth Engineer", null], ["Director of Engineering", null],
  ])("marketing %s ranks %s", (title, rank) => expect(titleRank(title, "marketing")).toBe(rank));
});

describe("construction technology relevance", () => {
  const check = (description: string, industry = "Software Development", name = "Acme") =>
    isRelevant({ name, description, industry, specialties: [] }, "Construction Technology", []);

  it.each([
    ["Construction management software that helps general contractors run projects."],
    ["We build autonomous robots for construction sites."],
    ["AI-powered preconstruction platform for estimators."],
    ["The all-in-one platform for subcontractors to manage field crews."],
    ["Drones and computer vision for tracking progress on the jobsite."],
    ["Digital twin tools for the built environment."],
  ])("accepts: %s", (text) => expect(check(text)).toBe(true));

  it("accepts a product company listed under a construction industry", () =>
    expect(check("BIM software for architects and builders.", "Construction")).toBe(true));

  it.each([
    ["Acme is a full service general contractor. We use the latest technology on every project.", "Construction"],
    ["Family-owned home remodeling and roofing. Licensed and insured. Free estimates.", "Construction"],
    ["We are a commercial construction company delivering schools and hospitals.", "Building Construction"],
    ["Civil works, excavation and concrete.", "Civil Engineering"],
    ["Payroll software for restaurants.", "Software Development"],
    ["Acme is a recruitment agency for the construction technology sector.", "Staffing and Recruiting"],
    ["", "Construction"],
  ])("rejects: %s", (text, industry) => expect(check(text, industry)).toBe(false));

  // Wording from real profiles returned by the first live collection.
  it.each([
    ["AG Adjustments", "Financial Services", "One of the nation's top collection agencies, serving B2B industries including food & beverage, hardware & construction, software & technology, distribution. Proprietary, innovative software systems improve outcomes for companies of all sizes."],
    ["Castaldo CPA", "Accounting", "We specialize in restaurants, transportation, construction, technology and entrepreneurial accounting."],
    ["RessaBuilt", "Construction", "We use our imagination combined with design acumen, and construction technology to transform the spaces in which our clients live."],
    ["Tabby's Contracting", "Construction", "We bring the latest in construction technology and installation methods to all our sites."],
    ["DPA", "Civil Engineering", "DPA provides a wide range of consulting, research and design services in all areas of construction technology."],
    ["GITBITZ Software", "IT Services and IT Consulting", "The most affordable IT enabled solutions possible. Our objective is to establish connections with individuals working in the construction sector."],
    ["Cadnet BIM", "Construction", "Cadnet provides professional BIM and 2D CAD services to architects and contractors. We can implement the latest BIM software."],
    ["ModernC", "Construction", "ModernC, LLC is a Building Information Modeling (BIM) Service company. The focus is to deliver advanced BIM technology and processes."],
    ["UP Recruitment", "Human Resources Services", "Our expertise spans Sales, Construction, Technology, Financial Services and Marketing."],
    ["Contech Alliance", "Industry Associations", "Contech Alliance is more than a platform. It accelerates the adoption of technology across construction and real estate."],
    ["Gray", "Construction", "Gray is a family-owned, fully integrated design-builder specializing in engineering, architecture, construction, digital & automation."],
    ["SITECH Gulf", "Construction", "Your Authorized Construction Technology Provider. A distribution network for the most rugged construction technology systems."],
    ["App Studio", "Software Development", "We build apps for healthcare, construction, retail and finance."],
  ])("rejects the real profile of %s", (name, industry, text) => expect(check(text, industry, name)).toBe(false));

  it.each([
    ["iSqFt", "Software Development", "The leader in providing on-line preconstruction management services to the construction industry."],
    ["SimpleBuild", "Construction", "SimpleBuild is a construction management platform that helps builders, re-modelers and contractors do their job more easily."],
    ["Vitus", "Software Development", "Streamline decision-making by sharing dashboards and curated 3D models. Vitus is the ultimate BIM co-pilot."],
    ["One.site", "Construction", "One.site is your digital toolbox complete with tools to manage health and safety and your workforce on construction sites."],
    ["Avant Leap", "Software Development", "We are at the forefront of the digital transformation of the AECO (Architecture, Engineering, Construction, and Operation) sector."],
  ])("accepts the real profile of %s", (name, industry, text) => expect(check(text, industry, name)).toBe(true));

  it("uses the configured phrases for any other industry", () => {
    const profile = { name: "Acme", description: "Payroll for restaurants", industry: null, specialties: [] };
    expect(isRelevant(profile, "Restaurant Tech", ["payroll"])).toBe(true);
    expect(isRelevant(profile, "Restaurant Tech", ["roll for"])).toBe(false);
  });
});

describe("settings", () => {
  it("rejects reversed ranges and out-of-range targets", () => {
    const ok = {
      industry: "Construction Technology", keywords: ["a", "a"], employees_min: 10, employees_max: 50,
      revenue_min: null, revenue_max: null, locations: [], monthly_target: 50, monthly_spend_limit_usd: 10, auto_collect: true,
    };
    expect(settingsSchema.parse(ok).keywords).toEqual(["a"]);
    expect(settingsSchema.safeParse({ ...ok, employees_min: 60 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...ok, monthly_target: 0 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...ok, monthly_target: 501 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...ok, employees_min: "10" }).success).toBe(false);
  });
});
