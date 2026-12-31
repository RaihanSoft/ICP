# API research

Checked on 29 December 2026 against Treg's documentation, its public catalog (`https://treg.to/catalog/endpoints/<id>`) and the providers' own references. A first live collection of one company has since run (see [test results](test-results.md)).

## Conclusion

Treg covers every requirement with one prepaid balance and no subscription. Direct Apollo access is not needed.

## Endpoints used

| Step | Endpoint | Listed price (USD) |
|---|---|---|
| Company search | `icypeas.companies.search` | 0.019 per started 50 rows |
| Revenue, size, location | `getleadsio.companies.search` | 0.0009 per company |
| Missing revenue | `apollo.companies.search` | 0.026 per page of up to 100 |
| People search | `getleadsio.people.search` | 0.000855 per person |
| People search, second source | `icypeas.people.search` | 0.019 per started 50 rows, empty is free |
| Find an email | `treg.people.email.find` | from 0.00099, varies by provider, capped here at 0.05 |
| Check an email | `treg.people.email.verify` | from 0.00075, varies by provider, capped here at 0.015 |

## Estimated cost

A simulated 50-company run cost **$0.63** at these prices. The simulation assumes a price of $0.005 per email found and invented match rates, so treat it as an order of magnitude. In the first live collection the one email lookup cost **$0.033**, well above that assumption, so expect a real 50-company run to cost more than the simulation. The proof of concept prints the real cost per company. The default limit of $10 a month is a ceiling, not an estimate.

## Treg facts the code relies on

- **Authentication:** `X-Treg-Token`, using a team token.
- **Pricing:** prepaid, stated 0% markup. The charge is in `X-Treg-Cost-Micro`.
- **Ceiling:** `X-Treg-Route-Max-Cost` refuses a call that could cost more.
- **Retries:** an `Idempotency-Key` returns the stored answer free for 24 hours.
- **Rate limits:** 429 with `Retry-After`. GetLeads allows 100 requests a minute and Icypeas 20 to 30 a second for its database.
- **Opt-outs:** 451 means the person opted out. The code drops them.
- **Free plan:** $1 sign-up credit is advertised, once per new verified account.

## Alternatives considered

| Provider | Finding |
|---|---|
| Apollo people search | Free, but last names are masked. Each reveal costs $0.026, about 30 times GetLeads. |
| People Data Labs | Not in Treg's catalog. |
| Hunter | Company enrichment is $0.0049, but revenue can be empty. Its email finder is one of the providers Treg can route to. |
| LeadMagic | $0.025 per company or person, dearer for the same fields. |
| Exa | Listed at $0.10 per search. Returns web pages rather than structured filters. |
| Apollo directly | Would add a separate account and credits. Kept only as a fallback idea. |

## Data use

Treg's terms say each provider's own terms apply to its data, and that some restrict reselling, redistributing or storing it. This tool is for internal use and keeps business contact details only. The terms of Icypeas and GetLeads were not found at the addresses tried, so **someone at RLA should confirm that storing their data is allowed**, and check privacy rules for the regions targeted, before large-scale use.
