"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { settingsSchema, type SavedSettings } from "@/lib/types";

const lines = (value: string) => value.split("\n").map((line) => line.trim()).filter(Boolean);
const number = (value: string) => (value.trim() === "" ? null : Number(value.replace(/[,\s$]/g, "")));
const shown = (value: number | null) => (value === null ? "" : String(value));

type Message = { kind: "ok" | "error"; text: string } | null;

export function SettingsForm({ initial }: { initial: SavedSettings }) {
  const [form, setForm] = useState({
    industry: initial.industry,
    keywords: initial.keywords.join("\n"),
    employees_min: shown(initial.employees_min),
    employees_max: shown(initial.employees_max),
    revenue_min: shown(initial.revenue_min),
    revenue_max: shown(initial.revenue_max),
    locations: initial.locations.join("\n"),
    monthly_target: String(initial.monthly_target),
    monthly_spend_limit_usd: String(initial.monthly_spend_limit_usd),
    auto_collect: initial.auto_collect,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const field = (name: Exclude<keyof typeof form, "auto_collect">) => ({
    id: name,
    value: form[name],
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }),
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = settingsSchema.safeParse({
      ...form,
      keywords: lines(form.keywords),
      locations: lines(form.locations),
      employees_min: number(form.employees_min),
      employees_max: number(form.employees_max),
      revenue_min: number(form.revenue_min),
      revenue_max: number(form.revenue_max),
      monthly_target: number(form.monthly_target),
      monthly_spend_limit_usd: number(form.monthly_spend_limit_usd),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const label = document.querySelector(`label[for="${String(issue.path[0])}"]`)?.textContent;
      return setMessage({ kind: "error", text: issue.code === "custom" || !label ? issue.message : `${label}: ${issue.message}` });
    }
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/settings", { method: "PUT", body: parsed.data });
      setMessage({ kind: "ok", text: "Settings saved." });
    } catch (error) {
      setMessage({ kind: "error", text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid items-start gap-6 lg:grid-cols-2" aria-label="ICP settings" noValidate>
      <Card title="Ideal customer profile">
        <Field id="industry" label="Industry"><Input {...field("industry")} /></Field>
        <Field id="keywords" label="Industry keywords" hint="One per line. A company can match any of them.">
          <Textarea {...field("keywords")} rows={6} aria-describedby="keywords-hint" />
        </Field>
        <Field id="locations" label="Locations" hint="One per line: a country, state or city. Leave empty for worldwide.">
          <Textarea {...field("locations")} rows={3} placeholder={"United States\nToronto, Canada"} aria-describedby="locations-hint" />
        </Field>
      </Card>
      <div className="grid gap-6">
        <Card title="Company size">
          <Range label="Employees" min={<Input {...field("employees_min")} inputMode="numeric" placeholder="No minimum" />}
            max={<Input {...field("employees_max")} inputMode="numeric" placeholder="No maximum" />} name="employees" />
          <Range label="Annual revenue (USD)" min={<Input {...field("revenue_min")} inputMode="numeric" placeholder="No minimum" />}
            max={<Input {...field("revenue_max")} inputMode="numeric" placeholder="No maximum" />} name="revenue" />
        </Card>
        <Card title="Collection">
          <div className="grid grid-cols-2 gap-4">
            <Field id="monthly_target" label="Company target"><Input {...field("monthly_target")} inputMode="numeric" /></Field>
            <Field id="monthly_spend_limit_usd" label="Monthly limit (USD)"><Input {...field("monthly_spend_limit_usd")} inputMode="decimal" /></Field>
          </div>
          <Label className="flex items-center gap-3 leading-5 font-normal text-body">
            <Switch checked={form.auto_collect} onCheckedChange={(checked) => setForm({ ...form, auto_collect: checked })} />
            <span>Collect automatically every month with these settings</span>
          </Label>
        </Card>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {message && (
            <p role={message.kind === "error" ? "alert" : "status"} className={message.kind === "error" ? "text-sm text-destructive" : "text-sm text-[#067647]"}>
              {message.text}
            </p>
          )}
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save settings"}</Button>
        </div>
      </div>
    </form>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border">
      <h2 className="flex h-14 items-center border-b px-5 text-base font-semibold">{title}</h2>
      <div className="grid gap-5 p-5">{children}</div>
    </section>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Range({ name, label, min, max }: { name: string; label: string; min: ReactNode; max: ReactNode }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm leading-none font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-3">
        <div><Label htmlFor={`${name}_min`} className="sr-only">{label} minimum</Label>{min}</div>
        <div><Label htmlFor={`${name}_max`} className="sr-only">{label} maximum</Label>{max}</div>
      </div>
    </fieldset>
  );
}
