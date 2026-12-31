import { currentUser, unauthorized } from "@/lib/auth";
import { allLeads } from "@/lib/db";

export async function GET() {
  if (!(await currentUser())) return unauthorized();
  return Response.json(await allLeads());
}
