import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ExternalLink, Mail } from "lucide-react";
import { EmailBadge, External, Missing, Tile } from "@/components/lead-parts";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { currentUser } from "@/lib/auth";
import { leadById } from "@/lib/db";
import { contactOf, employees, revenue } from "@/lib/leads";
import type { Contact } from "@/lib/types";

export const metadata: Metadata = { title: "Lead details" };

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  if (!(await currentUser())) redirect("/login");
  const lead = await leadById((await params).id);
  if (!lead) notFound();
  const collected = new Date(lead.collected_at).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <Tile name={lead.name} />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-[-0.02em] break-words">{lead.name}</h1>
          <p className="text-[13px] text-muted-foreground">{lead.location ?? "Location unavailable"}</p>
        </div>
        <a href={lead.website} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline" }))}>
          Visit website <ExternalLink aria-hidden />
        </a>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,9fr)_minmax(0,11fr)]">
        <Card title="Company">
          <dl>
            <Row label="Website"><External href={lead.website}>{lead.domain}</External></Row>
            <Row label="Industry">{lead.industry}</Row>
            <Row label="Employees">{employees(lead)}</Row>
            <Row label="Annual revenue">{revenue(lead)}</Row>
            <Row label="Location">{lead.location}</Row>
            <Row label="LinkedIn">{lead.linkedin_url && <External href={lead.linkedin_url}>Company page</External>}</Row>
            <Row label="Data source">{lead.source}</Row>
            <Row label="Collected">{collected}</Row>
          </dl>
        </Card>
        <div className="grid min-w-0 gap-6">
          <ContactCard title="CEO or founder" contact={contactOf(lead, "executive")} />
          <ContactCard title="Marketing leader" contact={contactOf(lead, "marketing")} />
        </div>
      </div>
    </>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border">
      <h2 className="flex h-14 items-center border-b px-5 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-12 grid-cols-[110px_minmax(0,1fr)] items-center gap-4 border-b border-[#f3f4f6] px-5 py-2.5 last:border-0 sm:grid-cols-[140px_minmax(0,1fr)]">
      <dt className="text-[13px] font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children || <Missing />}</dd>
    </div>
  );
}

function ContactCard({ title, contact }: { title: string; contact: Contact | undefined }) {
  if (!contact) {
    return <Card title={title}><p className="px-5 py-6 text-sm text-muted-foreground">No matching person was found.</p></Card>;
  }
  return (
    <Card title={title}>
      <div className="flex flex-wrap items-center gap-3 border-b border-[#f3f4f6] px-5 py-4">
        <Tile name={contact.full_name} round />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold break-words">{contact.full_name}</p>
          <p className="text-[13px] text-muted-foreground">{contact.title}</p>
        </div>
        {contact.email && (
          <a href={`mailto:${contact.email}`} className={buttonVariants({ size: "sm" })}><Mail aria-hidden /> Email</a>
        )}
      </div>
      <dl>
        <Row label="Business email">
          {contact.email ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="break-all">{contact.email}</span> <EmailBadge status={contact.email_status} />
            </span>
          ) : <Missing>Not found</Missing>}
        </Row>
        <Row label="LinkedIn">
          {contact.linkedin_url ? <External href={contact.linkedin_url}>View profile</External> : <Missing>Not found</Missing>}
        </Row>
        <Row label="Data source">{contact.source}</Row>
      </dl>
    </Card>
  );
}
