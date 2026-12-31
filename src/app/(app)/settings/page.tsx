import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SettingsForm } from "@/components/settings-form";
import { currentUser } from "@/lib/auth";
import { getSettings } from "@/lib/db";

export const metadata: Metadata = { title: "ICP settings" };

export default async function SettingsPage() {
  if (!(await currentUser())) redirect("/login");
  return <SettingsForm initial={await getSettings()} />;
}
