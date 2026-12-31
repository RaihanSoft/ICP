import type { Category } from "./types";

/** Titles sent to the people search. Results are still ranked by the rules below. */
export const SEARCH_TITLES: Record<Category, string[]> = {
  executive: ["CEO", "Chief Executive Officer", "Founder", "Co-Founder", "Cofounder"],
  marketing: [
    "CMO", "Chief Marketing Officer", "Chief Growth Officer",
    "VP of Marketing", "VP Marketing", "Vice President of Marketing", "Vice President Marketing",
    "Head of Marketing", "Marketing Director", "Director of Marketing", "Director Marketing",
    "Head of Growth", "VP of Growth", "VP Growth", "Vice President of Growth", "Growth Director", "Director of Growth",
  ],
};

// Someone who supports, used to be, or is not yet the senior person.
const NOT_THE_ROLE =
  /\b(assistant|associate|assoc|deputy|intern|trainee|junior|jr|coordinator|specialist|former|formerly|ex|past|retired|aspiring|advis[eo]r|chief of staff|office of|secretary|(?:reporting|report|support|partner|aide|right hand) (?:to|for))\b/;

const EXECUTIVE: RegExp[] = [
  /\b(ceo|chief executive(?: officer)?)\b/,
  /(?<!\bco )\bfounder\b/,
  /\b(co ?founder)\b/,
];

const VP = "(?:[se]?vp|(?:senior |executive )?vice president)";
const MARKETING: RegExp[] = [
  /\b(cmo|chief (?:\w+ ){0,3}marketing(?: \w+){0,3} officer|chief growth officer)\b/,
  new RegExp(`\\b${VP} (?:\\w+ ){0,3}marketing\\b`),
  /\bhead of (?:\w+ ){0,2}marketing\b|\bmarketing head\b/,
  /\bmarketing director\b/,
  /\bhead of (?:\w+ ){0,1}growth\b/,
  new RegExp(`\\b${VP} (?:\\w+ ){0,2}growth\\b`),
  /\bdirector (?:of )?(?:\w+ ){0,3}marketing\b/,
  /\bdirector (?:of )?(?:\w+ ){0,1}growth\b|\bgrowth director\b/,
];

/** Lower is better. Null means the title does not qualify. */
export function titleRank(title: string, category: Category): number | null {
  const clean = title
    .toLowerCase()
    .replace(/v\.p\./g, "vp")
    .replace(/c\.e\.o\.?/g, "ceo")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (NOT_THE_ROLE.test(clean)) return null;
  const rank = (category === "executive" ? EXECUTIVE : MARKETING).findIndex((rule) => rule.test(clean));
  return rank === -1 ? null : rank;
}
