import { currentUser, unauthorized } from "@/lib/auth";
import { allLeads } from "@/lib/db";
import { filterLeads, parseFilter, toCsv } from "@/lib/leads";

/** The table as CSV, with the same search and filter applied. */
export async function GET(request: Request) {
  if (!(await currentUser())) return unauthorized();
  const leads = filterLeads(await allLeads(), parseFilter(new URL(request.url).searchParams));
  const date = new Date().toISOString().slice(0, 10);
  return new Response(toCsv(leads), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="construction-tech-leads-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
