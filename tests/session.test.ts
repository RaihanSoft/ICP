import { describe, expect, it } from "vitest";
import { checkPassword, checkSession, claimedEmail, createSession, hashPassword, SESSION_SECONDS } from "@/lib/session";

describe("sign-in", () => {
  it("accepts only the right password, and salts each hash", async () => {
    const [a, b] = await Promise.all([hashPassword("correct horse"), hashPassword("correct horse")]);
    expect(a).not.toBe(b);
    expect(await checkPassword("correct horse", a)).toBe(true);
    expect(await checkPassword("wrong horse", a)).toBe(false);
  });

  it("rejects sessions that are altered, expired, or from an old password", () => {
    const session = createSession("ana@example.com", "hash", "secret", 0);
    expect(claimedEmail(session)).toBe("ana@example.com");
    expect(checkSession(session, "hash", "secret", 1)).toBe(true);
    expect(checkSession(session, "hash", "secret", SESSION_SECONDS * 1000)).toBe(false);
    expect(checkSession(session, "new hash", "secret", 1)).toBe(false);
    expect(checkSession(session, "hash", "other", 1)).toBe(false);
    const [, expires, signature] = session.split(".");
    const other = Buffer.from("bo@example.com").toString("base64url");
    expect(checkSession(`${other}.${expires}.${signature}`, "hash", "secret", 1)).toBe(false);
    expect(checkSession(session.replace(expires, "9999999999999"), "hash", "secret", 1)).toBe(false);
    for (const bad of ["", "..", "a.b.c"]) expect(checkSession(bad, "hash", "secret", 1)).toBe(false);
  });
});
