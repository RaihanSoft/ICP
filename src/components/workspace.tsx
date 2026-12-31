"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { RunSummary } from "@/lib/run-summary";
import { isActive, type Lead } from "@/lib/types";
import { LeadsTable } from "./leads-table";
import { RunStatus } from "./run-status";

const POLL_MS = 3000;

export function Workspace({ initialRun }: { initialRun: RunSummary | null }) {
  const [run, setRun] = useState(initialRun);
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const active = run !== null && isActive(run);
  const saved = run?.companies ?? 0;

  const loadLeads = useCallback(async () => {
    try {
      const next = await api<Lead[]>("/api/leads");
      setLeads(next);
      setLeadsError(null);
    } catch (error) {
      setLeadsError((error as Error).message);
    }
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await api<RunSummary | null>("/api/runs");
        if (!stopped) {
          setRun(next);
          setOffline(false);
        }
      } catch {
        if (!stopped) setOffline(true);
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    };
    if (active) timer = setTimeout(poll, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active]);

  // Load at the start, whenever companies are added, and when a run ends.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    void loadLeads();
  }, [loadLeads, saved, active]);

  async function generate() {
    setStarting(true);
    setStartError(null);
    try {
      setRun(await api<RunSummary>("/api/runs", { method: "POST" }));
    } catch (error) {
      setStartError((error as Error).message);
    } finally {
      setStarting(false);
    }
  }

  return (
    <>
      <RunStatus run={run} offline={offline} />
      {startError && <p role="alert" className="rounded-lg bg-[#fef2f2] px-4 py-3 text-sm text-destructive">{startError}</p>}
      <LeadsTable leads={leads} error={leadsError} onRetry={loadLeads} collecting={active} starting={starting} onGenerate={generate} />
    </>
  );
}
