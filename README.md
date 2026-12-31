# RLA Lead Generation

An internal tool that collects construction technology companies and their senior contacts, shows them in a searchable table with a details page for each, and exports them as CSV. It runs when someone chooses **Generate Leads**, and once a month on its own.

- Stack: Next.js, TypeScript, Tailwind CSS, shadcn/ui, Postgres (Neon), Treg for data
- API findings, prices and cost estimate: [docs/api-research.md](docs/api-research.md)
- Test results and known limitations: [docs/test-results.md](docs/test-results.md)

## Setup

You need Node.js 22 or later, a Postgres database such as Neon, and a Treg account with some balance.

1. **Install:** `npm install`
2. **Environment:** copy `.env.example` to `.env.local` and fill it in. For Treg, create a team token, not a personal one.
3. **Database:** `npm run db:migrate`
4. **Users:** `npm run user -- add ana@example.com` asks for a password. Run it again to change the password.
5. **Check the live data first:** `npm run poc -- --companies 10 --budget 1`. This spends real Treg balance, at most the budget given. It saves nothing.
6. **Run:** `npm run dev`, then open http://localhost:3000

Only people added in step 4 can sign in. `npm run user -- remove <email>` ends their access at once, and `npm run user -- list` shows everyone. Ten wrong passwords lock an account for 15 minutes.

## Deploy to Vercel

1. Import the repository and add the variables from `.env.example`. Mark the secret ones as sensitive.
2. Deploy. `vercel.json` schedules `/api/cron/collect` daily at 09:00 UTC, and Vercel sends `CRON_SECRET` with it.
3. Functions need a 300-second limit, which is the Vercel default.

On another host, call `GET /api/cron/collect` once a day with the header `Authorization: Bearer <CRON_SECRET>`, and set `APP_URL`.

## How collection works

1. Search companies by keyword, location, headcount and revenue (Icypeas).
2. Drop companies already collected, then those whose profile is not construction technology ([rules](src/lib/classify.ts)).
3. Add revenue, size and location (GetLeads, then Apollo for missing revenue).
4. Find a CEO or founder and a senior marketing leader ([title rules](src/lib/titles.ts)). Icypeas is the second source.
5. Check each email. Replace invalid ones and look up missing ones (Treg routed tools).
6. Save the company with its contacts, and repeat until the target is met or nothing is left.

Missing values are stored as missing and shown as "Unavailable" or "Not found". Nothing is guessed.

**Monthly runs.** The scheduler calls daily. The first call in a month starts that month's run, and later calls do nothing unless a run was interrupted. Automatic runs wait until someone has saved the settings once, so on first setup the first run starts at the next daily call.

**Limits.** Only one run can be active. The monthly limit covers all runs in a calendar month (UTC), and every provider call also carries its own price ceiling. Calls are tried at most four times, with a key that stops Treg charging twice.

**Interrupted runs.** A run saves its place. If the server stops, the open page or the next daily call continues it.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm test` | Tests, including the migration on a real Postgres engine |
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm run build` | Production build |
| `npm run db:migrate` | Apply new files in `db/migrations` |
| `npm run user` | Add, remove or list users |
| `npm run poc` | Live check against Treg. Options: `--companies`, `--budget`, `--location` |

To remove a person who asks for it, delete their row from the `contacts` table.
