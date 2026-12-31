import { Badge } from "@/components/ui/badge";
import { EMAIL_STATUS_LABEL } from "@/lib/leads";
import type { EmailStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export const Missing = ({ children = "Unavailable" }: { children?: string }) => (
  <span className="text-muted-foreground">{children}</span>
);

export function External({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-hover hover:underline">
      {children}
    </a>
  );
}

export function EmailBadge({ status }: { status: EmailStatus }) {
  return <Badge variant={status === "verified" ? "green" : "amber"}>{EMAIL_STATUS_LABEL[status]}</Badge>;
}

/** The first letter of a name, as Tasky shows teams and people. */
export function Tile({ name, round = false }: { name: string; round?: boolean }) {
  return (
    <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center bg-accent text-base font-bold text-accent-foreground", round ? "rounded-full" : "rounded-lg")}>
      {[...name][0]?.toUpperCase()}
    </span>
  );
}
