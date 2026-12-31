"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type MouseEvent } from "react";
import { Download, Plus, Search } from "lucide-react";
import { EmailBadge, External, Missing } from "@/components/lead-parts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CONTACT_FILTERS, contactOf, employees, filterLeads, revenue, type LeadFilter } from "@/lib/leads";
import type { Category, Contact, Lead } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE = 100;

export function LeadsTable({
  leads, error, onRetry, collecting, starting, onGenerate,
}: {
  leads: Lead[] | null;
  error: string | null;
  onRetry: () => void;
  collecting: boolean;
  starting: boolean;
  onGenerate: () => void;
}) {
  const [filter, setFilter] = useState<LeadFilter>({ q: "", contacts: "all" });
  const [limit, setLimit] = useState(PAGE);
  const shown = useMemo(() => filterLeads(leads ?? [], filter), [leads, filter]);
  const change = (next: Partial<LeadFilter>) => {
    setFilter({ ...filter, ...next });
    setLimit(PAGE);
  };

  const router = useRouter();
  // The whole row opens the details. Links inside it, and selecting text, keep working.
  const openRow = (event: MouseEvent, id: string) => {
    if ((event.target as Element).closest("a") || window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) window.open(`/leads/${id}`, "_blank", "noopener");
    else router.push(`/leads/${id}`);
  };

  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="leads-heading">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 id="leads-heading" className="mr-auto text-base font-semibold">
          All leads {leads && <span className="ml-1 text-[13px] font-medium text-muted-foreground tabular-nums">
            {shown.length === leads.length ? leads.length : `${shown.length} of ${leads.length}`}
          </span>}
        </h2>
        <div className="relative order-1 w-full sm:order-none sm:w-60">
          <Label htmlFor="lead-search" className="sr-only">Search leads</Label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="lead-search" type="search" placeholder="Search leads" className="pl-9" value={filter.q} onChange={(e) => change({ q: e.target.value })} />
        </div>
        <div className="order-1 flex-1 sm:order-none sm:flex-none">
          <Label htmlFor="lead-filter" className="sr-only">Filter by contacts</Label>
          <select id="lead-filter" value={filter.contacts} onChange={(e) => change({ contacts: e.target.value as LeadFilter["contacts"] })}
            className="h-9.5 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-body outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/15">
            {Object.entries(CONTACT_FILTERS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {shown.length > 0 ? (
          <a href={`/api/leads/export?${new URLSearchParams(filter)}`} download className={cn(buttonVariants({ variant: "outline" }), "order-1 sm:order-none")}><Download aria-hidden /> Export CSV</a>
        ) : (
          <Button variant="outline" disabled className="order-1 sm:order-none"><Download aria-hidden /> Export CSV</Button>
        )}
        <Button value="generate" onClick={onGenerate} disabled={collecting || starting}>
          <Plus aria-hidden /> {collecting ? "Collecting…" : starting ? "Starting…" : "Generate Leads"}
        </Button>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border px-5 py-4 text-sm">
          <span className="text-destructive">{error}</span>
          <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>
        </div>
      )}
      {!leads && !error && (
        <div className="grid gap-2" role="status" aria-label="Loading leads">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}
        </div>
      )}
      {leads && shown.length === 0 && (
        <p className="rounded-xl border px-5 py-12 text-center text-sm text-muted-foreground">
          {leads.length > 0 ? "No leads match this search." : collecting ? "Companies appear here as they are found." : "No leads yet. Collected companies will be listed here."}
        </p>
      )}
      {shown.length > 0 && (
        <div className="overflow-hidden rounded-xl border">
          <Table className="min-w-[980px]">
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Company</TableHead>
                <TableHead scope="col">Website</TableHead>
                <TableHead scope="col" className="text-right">Employees</TableHead>
                <TableHead scope="col" className="text-right">Revenue</TableHead>
                <TableHead scope="col">CEO or founder</TableHead>
                <TableHead scope="col">Marketing leader</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.slice(0, limit).map((lead) => (
                <TableRow key={lead.id} onClick={(event) => openRow(event, lead.id)} className="cursor-pointer [&>td]:align-top">
                  <TableCell className="min-w-40 whitespace-normal">
                    <Link href={`/leads/${lead.id}`} className="text-sm font-medium text-foreground outline-none hover:text-primary focus-visible:underline">{lead.name}</Link>
                    <div className="text-xs text-muted-foreground">{lead.location ?? "Location unavailable"}</div>
                  </TableCell>
                  <TableCell><External href={lead.website}>{lead.domain}</External></TableCell>
                  <TableCell className="text-right tabular-nums">{employees(lead) ?? <Missing />}</TableCell>
                  <TableCell className="text-right tabular-nums">{revenue(lead) ?? <Missing />}</TableCell>
                  <Person lead={lead} category="executive" />
                  <Person lead={lead} category="marketing" />
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {shown.length > limit && (
        <Button variant="outline" className="justify-self-center" onClick={() => setLimit(limit + PAGE)}>Show more</Button>
      )}
    </section>
  );
}

function Person({ lead, category }: { lead: Lead; category: Category }) {
  const contact: Contact | undefined = contactOf(lead, category);
  if (!contact) return <TableCell><Missing>Not found</Missing></TableCell>;
  return (
    <TableCell className="min-w-56 whitespace-normal">
      <div className="text-sm font-medium text-foreground">{contact.full_name}</div>
      <div className="text-xs text-muted-foreground">{contact.title}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        {contact.email ? <a href={`mailto:${contact.email}`} className="break-all hover:underline">{contact.email}</a> : <Missing>Email not found</Missing>}
        {contact.email && <EmailBadge status={contact.email_status} />}
      </div>
      {contact.linkedin_url ? <External href={contact.linkedin_url}>LinkedIn</External> : <Missing>LinkedIn not found</Missing>}
    </TableCell>
  );
}
