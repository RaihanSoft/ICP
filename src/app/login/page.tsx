import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return (
    <main className="mx-auto flex w-full max-w-[432px] flex-1 flex-col items-center justify-center gap-8 px-4 py-16">
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-accent text-base font-bold text-accent-foreground">RL</span>
        <span className="text-2xl font-bold tracking-[-0.02em]">RLA Leads</span>
      </div>
      <div className="grid justify-items-center gap-2 text-center">
        <h1 className="text-[26px] leading-[34px] font-semibold tracking-[-0.02em]">Welcome</h1>
        <p className="text-[15px] text-[#4b5563]">Log in to collect and review your leads.</p>
      </div>
      <LoginForm />
      <p className="text-center text-xs leading-[18px] text-muted-foreground">This is a private workspace. Ask an administrator for an account.</p>
    </main>
  );
}
