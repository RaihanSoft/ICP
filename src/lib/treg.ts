import { createHash } from "node:crypto";

/** Stops the whole run: retrying or carrying on cannot help. */
export class FatalError extends Error {}
/** The run's spending limit leaves no room for the next call. */
export class BudgetError extends Error {}
/** One call failed for good. The run can carry on without it. */
export class CallError extends Error {}
/** The person is on the provider's opt-out list. Drop them. */
export class OptedOutError extends Error {}

export type Endpoint = {
  id: string;
  /** The most one call may cost, in US dollars. Sent to Treg as a hard ceiling. */
  maxCostUsd: number;
  query?: [string, string][];
  body?: unknown;
  headers?: Record<string, string>;
};

export type TregOptions = {
  token: string;
  baseUrl?: string;
  runId: string;
  /** Dollars this run may still spend, in millionths. */
  budgetMicro: number;
  onUsage: (endpoint: string, costMicro: number) => Promise<void>;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};

const MAX_ATTEMPTS = 4;
const TIMEOUT_MS = 75_000; // routed calls can poll a slow provider for 60 seconds
const MAX_WAIT_MS = 30_000;

// Refusals about the account rather than the request.
const FATAL_CODES: Record<string, string> = {
  insufficient_balance: "The Treg balance is empty. Top it up, then run again.",
  funds_required: "Treg needs a paid balance for this provider. Add funds, then run again.",
  own_key_required: "Treg no longer serves this provider on its own key.",
  member_spend_cap_reached: "The Treg daily spend limit for this key was reached.",
  platform_daily_cap_reached: "The Treg daily spend limit for the team was reached.",
  trial_allowance_reached: "The Treg free allowance for today is used up.",
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function errorCode(body: unknown, headers: Headers): string {
  const detail = isObject(body) && isObject(body.detail) ? body.detail : body;
  const code = isObject(detail) && typeof detail.error === "string" ? detail.error : "";
  return code || headers.get("x-treg-error-code") || "";
}

/**
 * The only place that talks to Treg. Every call is capped, counted, retried a
 * fixed number of times, and carries an idempotency key so a retry is never paid twice.
 */
export class Treg {
  private spent = 0;
  private reserved = 0;

  constructor(private readonly options: TregOptions) {}

  async call(endpoint: Endpoint): Promise<unknown> {
    const { maxCostUsd } = endpoint;
    const reserve = Math.ceil(maxCostUsd * 1e6);
    if (this.spent + this.reserved + reserve > this.options.budgetMicro) {
      throw new BudgetError("The monthly spending limit was reached.");
    }
    this.reserved += reserve;
    try {
      return await this.send(endpoint);
    } finally {
      this.reserved -= reserve;
    }
  }

  private async send({ id, maxCostUsd, query, body, headers }: Endpoint): Promise<unknown> {
    const { token, runId, onUsage } = this.options;
    const doFetch = this.options.fetch ?? fetch;
    const sleep = this.options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));

    const url = new URL(`/call/${id}`, this.options.baseUrl ?? "https://treg.to");
    for (const [key, value] of query ?? []) url.searchParams.append(key, value);
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const key = createHash("sha256").update([runId, url.href, payload ?? ""].join("\n")).digest("hex");

    let problem = "no response";
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      let response: Response;
      let raw: string;
      try {
        response = await doFetch(url, {
          method: "POST",
          body: payload,
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: {
            "X-Treg-Token": token,
            "X-Treg-Meta": `app=rla-leadgen, run=${runId}`,
            "X-Treg-Route-Max-Cost": String(maxCostUsd),
            "Idempotency-Key": key,
            ...(payload ? { "Content-Type": "application/json" } : {}),
            ...headers,
          },
        });
        raw = await response.text();
      } catch (error) {
        problem = error instanceof Error && error.name === "TimeoutError" ? "timed out" : "network error";
        if (attempt < MAX_ATTEMPTS) await sleep(1000 * 2 ** (attempt - 1));
        continue;
      }

      const cost = Number(response.headers.get("x-treg-cost-micro") ?? 0);
      if (Number.isFinite(cost)) {
        this.spent += cost;
        await onUsage(id, cost);
      }

      let parsed: unknown = null;
      try {
        parsed = JSON.parse(raw);
      } catch {
        // Handled below: a success must be JSON, an error need not be.
      }

      const { status } = response;
      if (response.headers.get("x-treg-result-state") === "empty") return parsed;
      if (response.ok) {
        if (parsed === null) throw new CallError(`${id}: the answer was not JSON`);
        return parsed;
      }

      const code = errorCode(parsed, response.headers);
      problem = `HTTP ${status}${code ? ` (${code})` : ""}`;
      if (status === 451) throw new OptedOutError(`${id}: opted out`);
      const fromTreg = response.headers.get("x-treg-error") === "1";
      if (fromTreg && status === 401) throw new FatalError("Treg rejected TREG_TOKEN. Check the key.");
      if (FATAL_CODES[code]) throw new FatalError(FATAL_CODES[code]);

      const retryable =
        status === 429 || status >= 500 || (status === 409 && code.startsWith("idempotency"));
      if (!retryable) break;
      if (attempt < MAX_ATTEMPTS) {
        const wait = Number(response.headers.get("retry-after"));
        await sleep(Math.min(wait > 0 ? wait * 1000 : 1000 * 2 ** (attempt - 1), MAX_WAIT_MS));
      }
    }
    throw new CallError(`${id}: ${problem}`);
  }
}
