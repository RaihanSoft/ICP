export type Profile = {
  name: string;
  description: string | null;
  industry: string | null;
  specialties: string[];
};

const SECTOR =
  "(?:construction|contractors?|subcontractors?|sub contractors?|job ?sites?|building sites?|bim|building information model+ing|aeco?|preconstruction|home ?builders?|builders|built environment|civil engineering|scaffold\\w*|heavy equipment|rebar|concrete)";

// Things a vendor sells. "Technology", "solutions" and "tools" are left out: contractors use those words too.
const PRODUCT =
  "(?:software|saas|platforms?|apps?|robot\\w*|drones?|sensors?|wearables?|telematics|erp|marketplace|operating system|digital twins?|digital tool\\w*|computer vision|artificial intelligence|ai|3d (?:\\w+ )?print\\w*)";

// The company sells a product for the sector. A comma ends a phrase, so lists of industries served do not count.
const SELLS_TO_SECTOR = [
  new RegExp(`(?<!\\b(?:use|uses|using|utili[sz]\\w+|implement\\w*|latest) (?:\\w+ ){0,3})\\b${SECTOR} (?:\\w+ ){0,3}${PRODUCT}\\b`),
  new RegExp(`\\b${PRODUCT}\\b[^.]{0,60}\\bfor\\b[^.,]{0,60}\\b${SECTOR}\\b`),
  new RegExp(`\\bdigital (?:tool\\w*|platform)\\b[^.]{0,120}\\b${SECTOR}\\b`),
  /\b(?:contech|con tech|construction tech(?:nology)?) (?:company|startup|start up|scale ?up)\b/,
];

// Companies the directory files under these industries make products, so naming the sector is enough.
const MAKES_PRODUCTS = /\b(?:software|saas|computing|robot\w*|automation)\b/;

const NOT_A_VENDOR =
  /\b(?:associations?|civic|non ?profit|accounting|staffing|recruiting|law practice|legal services|research services|higher education|venture capital|podcast)\b/;

// The company describing itself as a contractor or a service firm, not its customers.
const TRADITIONAL =
  /\b(?:is|are|as|we re|were) (?:an? |the |one of )?(?:\w+ ){0,8}(?:general contractors?|construction (?:company|firm|contractors?|group)|contracting (?:company|firm)|home ?builders?|design builders?|design build (?:company|firm)|roofing (?:company|contractor)|engineering firm|architecture firm|staffing (?:agency|firm)|recruit\w+ (?:agency|firm)|trade association|law firm)\b|\b(?:licensed and insured|licensed bonded|free estimates?|kitchen and bath|home remodel\w*)\b|\b(?:bim|cad|drafting|model+ing|architectural|engineering|consulting|accounting|tax|recruitment) (?:support )?services?\b/;

/** Lower case, with sentence ends as "." and list separators as ",". */
const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[!?\n•|]+/g, ".")
    .replace(/[;:]+/g, ",")
    .replace(/[^\p{L}\p{N}.,]+/gu, " ")
    .replace(/\s*([.,])\s*/g, "$1 ")
    .replace(/\s+/g, " ")
    .trim();

const words = (value: string) => normalize(value).replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();

/** Remove the middle items of lists such as "food, construction, retail". */
const withoutLists = (value: string) => value.replace(/(?<=, )(?:\w+ ){0,2}\w+(?=,)/g, "");

/**
 * Decide from the company's own profile whether it belongs to the target industry.
 * Construction technology has specific rules, because "construction" alone mostly
 * matches contractors. Any other industry needs one of its phrases to appear.
 */
export function isRelevant(profile: Profile, industry: string, keywords: string[]): boolean {
  const text = [profile.name, profile.description, profile.specialties.join(". ")].filter(Boolean).join(". ");

  if (!/construction|contech/i.test(industry)) {
    const body = ` ${words(`${text}. ${profile.industry ?? ""}`)} `;
    return [industry, ...keywords].some((phrase) => body.includes(` ${words(phrase)} `));
  }

  const body = normalize(text);
  const listedAs = words(profile.industry ?? "");
  if (NOT_A_VENDOR.test(listedAs) || TRADITIONAL.test(body)) return false;
  if (SELLS_TO_SECTOR.some((rule) => rule.test(body))) return true;
  return MAKES_PRODUCTS.test(listedAs) && new RegExp(`\\b${SECTOR}\\b`).test(withoutLists(body));
}
