"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowLeft, Building2, LogOut, Menu, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, X } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Leads", icon: Building2 },
  { href: "/settings", label: "ICP settings", icon: SlidersHorizontal },
];
const ICON_BUTTON =
  "flex shrink-0 items-center justify-center rounded-lg text-[#4b5563] outline-none hover:bg-[#1118270d] focus-visible:ring-3 focus-visible:ring-ring/30";

export function AppShell({ user, children }: { user: string; children: ReactNode }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const today = useSyncExternalStore(
    () => () => {},
    () => new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }),
    () => "",
  );
  const label = cn("min-w-0", collapsed && "lg:hidden");

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return (
    <div className="flex min-h-dvh flex-1">
      {open && <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-0 z-30 bg-[#11182747] lg:hidden" />}
      <aside
        id="sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex h-dvh w-[min(88vw,20rem)] shrink-0 flex-col gap-6 border-r border-sidebar-border bg-sidebar px-3 pt-2.5 pb-3 transition-[translate,visibility] lg:sticky lg:top-0 lg:visible lg:translate-x-0",
          open ? "visible translate-x-0" : "invisible -translate-x-full",
          collapsed ? "lg:w-16" : "lg:w-60",
        )}
      >
        <div className={cn("flex h-11 items-center gap-2.5 pl-1", collapsed && "lg:justify-center lg:pl-0")}>
          <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground", collapsed && "lg:hidden")}>RL</span>
          <span className={cn(label, "flex-1")}>
            <strong className="block truncate text-sm font-semibold">RLA Leads</strong>
            <span className="block truncate text-xs text-muted-foreground">Right Left Agency</span>
          </span>
          <button type="button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed(!collapsed)} className={cn(ICON_BUTTON, "hidden size-8.5 lg:flex")}>
            {collapsed ? <PanelLeftOpen className="size-4.5" /> : <PanelLeftClose className="size-4.5" />}
          </button>
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className={cn(ICON_BUTTON, "size-11 lg:hidden")}><X className="size-5" /></button>
        </div>

        <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5">
          {NAV.map(({ href, label: name, icon: Icon }) => {
            const current = href === "/" ? path === "/" || path.startsWith("/leads/") : path.startsWith(href);
            return (
              <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={current ? "page" : undefined} title={collapsed ? name : undefined}
                className={cn(
                  "flex h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-sidebar-foreground outline-none hover:bg-[#1118270d] focus-visible:ring-3 focus-visible:ring-ring/30 lg:h-9",
                  current && "bg-sidebar-accent text-sidebar-accent-foreground",
                  collapsed && "lg:justify-center lg:px-0",
                )}>
                <Icon aria-hidden className="size-4.5 shrink-0" strokeWidth={1.75} />
                <span className={cn("truncate", collapsed && "lg:sr-only")}>{name}</span>
              </Link>
            );
          })}
        </nav>

        <form action={signOut} className={cn("flex items-center gap-2.5 pl-1", collapsed && "lg:justify-center lg:pl-0")}>
          <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-full bg-[#dbeafe] text-xs font-semibold text-[#1e40af]", collapsed && "lg:hidden")}>
            {user[0].toUpperCase()}
          </span>
          <span title={user} className={cn(label, "flex-1 truncate text-[13px] font-medium")}>{user}</span>
          <button type="submit" aria-label="Sign out" title="Sign out" className={cn(ICON_BUTTON, "size-11 lg:size-8.5")}><LogOut className="size-4.5" strokeWidth={1.75} /></button>
        </form>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4 lg:px-8">
          <button type="button" aria-label="Open menu" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(true)} className={cn(ICON_BUTTON, "-ml-2 size-11 lg:hidden")}><Menu className="size-5" /></button>
          {path.startsWith("/leads/") ? (
            <Link href="/" className="flex items-center gap-1.5 rounded-lg text-sm font-medium text-body outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30">
              <ArrowLeft aria-hidden className="size-4" /> All leads
            </Link>
          ) : (
            <h1 className="text-lg font-semibold tracking-[-0.02em]">{NAV.find((item) => item.href === path)?.label}</h1>
          )}
          <span className="ml-auto hidden text-sm font-medium text-body sm:inline">{today}</span>
        </header>
        <main className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 lg:px-8 lg:py-7">{children}</main>
      </div>
    </div>
  );
}
