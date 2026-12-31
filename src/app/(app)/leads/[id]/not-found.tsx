import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function LeadNotFound() {
  return (
    <div className="grid justify-items-center gap-3 rounded-xl border px-5 py-16 text-center">
      <h1 className="text-base font-semibold">Lead not found</h1>
      <p className="text-sm text-muted-foreground">It may have been removed, or the link is incomplete.</p>
      <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>Back to leads</Link>
    </div>
  );
}
