import { parse } from "tldts";

// Directory rows sometimes list a social, booking or shop link as the website.
const NOT_A_COMPANY_SITE = new Set([
  "linkedin.com", "facebook.com", "instagram.com", "twitter.com", "x.com", "youtube.com", "tiktok.com",
  "linktr.ee", "calendly.com", "stripe.com", "google.com", "goo.gl", "bit.ly", "ow.ly", "tinyurl.com", "github.com", "medium.com",
  "notion.so", "notion.site", "apple.com", "crunchbase.com", "eventbrite.com", "typeform.com", "wa.me",
  "whatsapp.com", "t.me", "carrd.co", "about.me", "beacons.ai", "substack.com", "amazon.com",
]);

const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "msn.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "mail.com", "yandex.com",
]);

/** The registrable domain of a URL, host or email address, or null. */
export function registrableDomain(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const { domain, isIcann, isPrivate } = parse(value.trim().toLowerCase(), { allowPrivateDomains: true });
  return domain && (isIcann || isPrivate) ? domain : null;
}

export function companyDomain(website: unknown): string | null {
  const domain = registrableDomain(website);
  return domain && !NOT_A_COMPANY_SITE.has(domain) ? domain : null;
}

/** A canonical linkedin.com/in/… or /company/… URL, or null. */
export function linkedinUrl(value: unknown, kind: "in" | "company"): string | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(in|company)\/([^/?#\s]+)/i);
  if (!match || match[1].toLowerCase() !== kind) return null;
  return `https://www.linkedin.com/${kind}/${match[2].toLowerCase()}`;
}

/** The address if it is well formed and on the company's own domain, or null. */
export function businessEmail(value: unknown, domain: string): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (!/^[^\s@,;<>()"]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return null;
  const mailDomain = registrableDomain(email.split("@")[1]);
  return mailDomain === domain && !FREE_MAIL.has(mailDomain) ? email : null;
}

export function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  return clean && !/^(n\/?a|null|none|unknown|undefined|-)$/i.test(clean) ? clean : null;
}

export function positive(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

const UNIT: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };

/** Parse "$10M to <$50M", "11-50", "<$1M" or "10001+" into bounds. */
export function parseRange(label: string | null): { min: number; max: number } | null {
  if (!label) return null;
  const numbers = [...label.toLowerCase().replace(/,/g, "").matchAll(/(\d+(?:\.\d+)?)\s*([kmb])?/g)].map(
    (m) => Number(m[1]) * (UNIT[m[2]] ?? 1),
  );
  if (numbers.length === 0) return null;
  if (numbers.length > 1) return { min: numbers[0], max: numbers[1] };
  if (label.trim().startsWith("<")) return { min: 0, max: numbers[0] };
  if (label.includes("+") || label.trim().startsWith(">")) return { min: numbers[0], max: Infinity };
  return { min: numbers[0], max: numbers[0] };
}

/** False only when a known value is clearly outside the limits. Unknown passes. */
export function withinLimits(
  exact: number | null,
  range: string | null,
  min: number | null,
  max: number | null,
): boolean {
  const known = exact !== null ? { min: exact, max: exact } : parseRange(range);
  if (!known) return true;
  return (min === null || known.max >= min) && (max === null || known.min <= max);
}

const COUNTRY_CODES = new Map<string, string>([
  ["usa", "US"], ["u.s.", "US"], ["u.s.a.", "US"], ["united states of america", "US"], ["america", "US"],
  ["uk", "GB"], ["u.k.", "GB"], ["great britain", "GB"], ["uae", "AE"], ["south korea", "KR"], ["czech republic", "CZ"],
]);
const names = new Intl.DisplayNames(["en"], { type: "region" });
for (let a = 65; a <= 90; a++) {
  for (let b = 65; b <= 90; b++) {
    // Resolving through Locale turns retired codes (DD) into current ones (DE).
    const code = new Intl.Locale(`und-${String.fromCharCode(a, b)}`).region!;
    const name = names.of(code);
    if (name && name !== code) COUNTRY_CODES.set(name.toLowerCase(), code);
  }
}
COUNTRY_CODES.set("georgia", "Georgia"); // the US state is as likely as the country

/** Country names become the two-letter codes Icypeas recommends; places pass through. */
export function searchLocation(value: string): string {
  return COUNTRY_CODES.get(value.trim().toLowerCase()) ?? value.trim();
}
