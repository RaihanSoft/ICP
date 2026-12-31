/** Fetch JSON from this app's own API. Throws an Error with a message fit to show. */
export async function api<T>(path: string, init?: { method: string; body?: unknown }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init?.method,
      cache: "no-store",
      ...(init?.body !== undefined && {
        body: JSON.stringify(init.body),
        headers: { "Content-Type": "application/json" },
      }),
    });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? "Something went wrong on the server. Try again.");
  return body as T;
}
