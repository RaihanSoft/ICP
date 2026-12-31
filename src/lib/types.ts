import { z } from "zod";

const optionalCount = z.number().int().min(0).max(1_000_000_000_000).nullable();
const phrases = z
  .array(z.string().trim().min(1).max(100))
  .max(30)
  .transform((list) => [...new Set(list)]);

export const settingsSchema = z
  .object({
    industry: z.string().trim().min(2).max(100),
    keywords: phrases,
    employees_min: optionalCount,
    employees_max: optionalCount,
    revenue_min: optionalCount,
    revenue_max: optionalCount,
    locations: phrases,
    monthly_target: z.number().int().min(1).max(500),
    monthly_spend_limit_usd: z.number().min(0.1).max(1000),
    auto_collect: z.boolean(),
  })
  .refine((s) => s.employees_min === null || s.employees_max === null || s.employees_min <= s.employees_max, {
    message: "Minimum employees is higher than the maximum",
    path: ["employees_min"],
  })
  .refine((s) => s.revenue_min === null || s.revenue_max === null || s.revenue_min <= s.revenue_max, {
    message: "Minimum revenue is higher than the maximum",
    path: ["revenue_min"],
  });

export type Settings = z.infer<typeof settingsSchema>;
export type SavedSettings = Settings & { confirmed_at: string | null };

export type Category = "executive" | "marketing";
export type EmailStatus = "verified" | "catch_all" | "unverified" | "unavailable";

export type Company = {
  name: string;
  website: string;
  domain: string;
  provider_id: string | null;
  linkedin_url: string | null;
  industry: string | null;
  employee_count: number | null;
  employee_range: string | null;
  revenue_usd: number | null;
  revenue_range: string | null;
  location: string | null;
  source: string;
};

export type Contact = {
  category: Category;
  full_name: string;
  title: string;
  email: string | null;
  email_status: EmailStatus;
  linkedin_url: string | null;
  source: string;
};

export type Lead = Company & { id: string; collected_at: string; contacts: Contact[] };

/** Where a run is up to. Saved as it goes, so another worker can carry on. */
export type Progress = {
  cursor?: string | null;
  /** Domains already handled on the current page. */
  seen?: string[];
  pages?: number;
  examined?: number;
  already_collected?: number;
  not_relevant?: number;
  outside_filters?: number;
  no_contact?: number;
  warnings?: string[];
};

export type RunStatus = "queued" | "running" | "completed" | "partial" | "failed";

export type Run = {
  id: string;
  trigger: "manual" | "scheduled";
  status: RunStatus;
  settings: Settings;
  requested_companies: number;
  collected_companies: number;
  collected_contacts: number;
  progress: Progress;
  usage: Record<string, { calls: number; cost_micro: number }>;
  cost_micro: number;
  error: string | null;
  lease_token: string | null;
  lease_until: string | null;
  attempts: number;
  created_at: string;
  completed_at: string | null;
};

export const isActive = (run: Pick<Run, "status">) => run.status === "queued" || run.status === "running";
