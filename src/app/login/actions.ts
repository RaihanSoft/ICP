"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { endSession, startSession } from "@/lib/auth";

const credentials = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()), password: z.string().min(1).max(200) });

export async function signIn(_: string | null, form: FormData): Promise<string | null> {
  const parsed = credentials.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "Enter your email and password.";
  const result = await startSession(parsed.data.email, parsed.data.password);
  if (result === "locked") return "Too many attempts. Try again in 15 minutes.";
  if (result === "wrong") return "That email and password do not match.";
  redirect("/");
}

export async function signOut() {
  await endSession();
  redirect("/login");
}
