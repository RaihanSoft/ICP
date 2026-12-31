import { redirect } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { currentUser } from "@/lib/auth";
import { latestRun } from "@/lib/db";
import { runSummary } from "@/lib/run-summary";

// Pages check the session themselves: a layout is not run again when moving between pages.
export default async function LeadsPage() {
  if (!(await currentUser())) redirect("/login");
  const run = await latestRun();
  return <Workspace initialRun={run && runSummary(run)} />;
}
