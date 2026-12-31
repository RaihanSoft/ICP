# Test results and limitations

Last run: 29 December 2026.

## Tested

**Automated tests (`npm test`):** 141 tests cover filters, title and relevance rules, duplicates, incomplete answers, rate limits, retries, spending limits, opt-outs, pausing and resuming, CSV, access, and the migration on Postgres.

**End to end:** the production build ran in a browser against a local Postgres 19. Treg was a stand-in, and every company in the test was invented.

| Check | Result |
|---|---|
| Signed-out requests to every API route | Refused |
| Wrong password, and an unknown email | Refused with the same message |
| Right password after 11 wrong ones | Locked for 15 minutes |
| Data request after signing out | Refused |
| 50 companies requested | 50 collected, no duplicates |
| Second start during a run, plus three scheduler calls | One run only |
| Second collection of 50 | 50 new companies, 100 distinct in total |
| Second scheduled run in one month | Did not start |
| Server killed after 11 companies | Resumed to exactly 50, no duplicates |
| Empty Treg balance | Clear message, run marked failed |
| Search, filter and CSV export | Matched the table |
| Lead details from a row click, the keyboard and a direct link | Opened, and refused when signed out |
| Unknown lead address | "Lead not found" page |
| Phone width | No sideways overflow |
| Keys in the browser bundle | None found |

## First live collection

On 29 December 2026 one company was requested and one was collected, with one contact, for **$0.11** and no provider errors. The company was a debt collection agency, which was wrong.

The search had returned 47 usable profiles. The relevance rules accepted 20 of them, most of them wrongly. The rules were rewritten against those profiles and now accept 8. One is a Trimble equipment dealer that also sells software, and one is a general software firm that names construction as a market. The real wording is in `tests/rules.test.ts`. The rules were tuned on this one page, so review the next live results too.

## Not tested

- A live collection of 50 companies, and live results under the current relevance rules beyond the 47 profiles below.
- Deployment to Vercel, including its scheduler and the handover of runs longer than three minutes.

## Known limitations

- Relevance is judged by rules on the company's own profile text. Expect some misses. Review the first results and adjust the keywords or `src/lib/classify.ts`.
- With a revenue filter, the search leaves out companies whose revenue Icypeas does not know.
- An email on a different domain from the company's website is treated as not found, to avoid former employers' addresses.
- Companies without a qualifying contact are not remembered, so later runs check them again at a small cost.
- The spending limit counts recorded charges. A call cut off by a crash may be missing from the total.
