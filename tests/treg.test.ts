import { describe, expect, it, vi } from "vitest";
import { BudgetError, CallError, FatalError, OptedOutError, Treg } from "@/lib/treg";

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> } | Error;

function client(replies: Reply[], budgetMicro = 1_000_000) {
  const usage: [string, number][] = [];
  const waits: number[] = [];
  const doFetch = vi.fn(async (url: URL | RequestInfo, init?: RequestInit) => {
    void url; void init;
    const reply = replies.shift();
    if (!reply) throw new Error("unexpected call");
    if (reply instanceof Error) throw reply;
    return new Response(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body ?? {}), {
      status: reply.status ?? 200, headers: reply.headers,
    });
  });
  const treg = new Treg({
    token: "secret", runId: "run-1", budgetMicro, fetch: doFetch as typeof fetch,
    sleep: async (ms) => void waits.push(ms), onUsage: async (id, cost) => void usage.push([id, cost]),
  });
  return { treg, doFetch, usage, waits };
}
const endpoint = { id: "x.search", maxCostUsd: 0.1, body: { a: 1 } };
const treg = { "x-treg-error": "1" };

describe("Treg client", () => {
  it("sends the token, ceiling and key, and records the cost", async () => {
    const { treg: t, doFetch, usage } = client([{ body: { ok: 1 }, headers: { "x-treg-cost-micro": "19000" } }]);
    expect(await t.call(endpoint)).toEqual({ ok: 1 });
    const [url, init] = doFetch.mock.calls[0];
    expect(String(url)).toBe("https://treg.to/call/x.search");
    expect(init!.headers).toMatchObject({ "X-Treg-Token": "secret", "X-Treg-Route-Max-Cost": "0.1" });
    expect(usage).toEqual([["x.search", 19000]]);
  });

  it("retries rate limits and dropped connections with the same idempotency key", async () => {
    const { treg: t, doFetch, waits } = client([
      { status: 429, headers: { "retry-after": "7" } }, new TypeError("fetch failed"), { status: 503 }, { body: { ok: 1 } },
    ]);
    await t.call(endpoint);
    const keys = doFetch.mock.calls.map(([, init]) => (init!.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys).toHaveLength(4);
    expect(new Set(keys).size).toBe(1);
    expect(waits[0]).toBe(7000);
  });

  it("gives up after four attempts", async () => {
    const { treg: t, doFetch } = client(Array.from({ length: 9 }, () => ({ status: 500 })));
    await expect(t.call(endpoint)).rejects.toThrow(CallError);
    expect(doFetch).toHaveBeenCalledTimes(4);
  });

  it("does not retry a bad request", async () => {
    const { treg: t, doFetch } = client([{ status: 400, body: { detail: { error: "catalog_parameter_invalid" } }, headers: treg }]);
    await expect(t.call(endpoint)).rejects.toThrow("catalog_parameter_invalid");
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it("stops the run on account problems, without showing Treg's own text", async () => {
    const bad = client([{ status: 401, body: { detail: "invalid token" }, headers: treg }]);
    await expect(bad.treg.call(endpoint)).rejects.toThrow(FatalError);
    const broke = client([{ status: 402, body: { detail: { error: "insufficient_balance", balance_micro: 5, topup_url: "https://pay" } }, headers: treg }]);
    const error = (await broke.treg.call(endpoint).catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(FatalError);
    expect(error.message).not.toContain("https://pay");
  });

  it("reports opt-outs and treats an empty result as an answer", async () => {
    await expect(client([{ status: 451 }]).treg.call(endpoint)).rejects.toThrow(OptedOutError);
    const empty = client([{ status: 404, body: { data: null }, headers: { "x-treg-result-state": "empty" } }]);
    expect(await empty.treg.call(endpoint)).toEqual({ data: null });
  });

  it("refuses a call the budget cannot cover, counting calls in flight", async () => {
    const { treg: t, doFetch } = client([{ headers: { "x-treg-cost-micro": "60000" } }, {}], 150_000);
    const first = t.call(endpoint);
    await expect(t.call({ ...endpoint, body: { a: 2 } })).rejects.toThrow(BudgetError);
    await first;
    await expect(t.call({ ...endpoint, body: { a: 3 } })).rejects.toThrow(BudgetError);
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it("rejects a success that is not JSON", async () => {
    await expect(client([{ body: "<html>" }]).treg.call(endpoint)).rejects.toThrow(CallError);
  });
});
