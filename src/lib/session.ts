import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const DAYS = 7;
export const SESSION_SECONDS = DAYS * 24 * 60 * 60;
export const MIN_PASSWORD = 12;

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt)).toString("hex")}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":").map((part) => Buffer.from(part, "hex"));
  const given = await derive(password, salt);
  return given.length === key.length && timingSafeEqual(given, key);
}

// The password hash is part of the signature, so a new password ends old sessions.
const sign = (email: string, expires: number, passwordHash: string, secret: string) =>
  createHmac("sha256", secret).update(JSON.stringify([email, expires, passwordHash])).digest();

export function createSession(email: string, passwordHash: string, secret: string, now = Date.now()): string {
  const expires = now + SESSION_SECONDS * 1000;
  return [Buffer.from(email).toString("base64url"), expires, sign(email, expires, passwordHash, secret).toString("base64url")].join(".");
}

/** The email a session claims. Trust it only after checkSession. */
export const claimedEmail = (session: string) => Buffer.from(session.split(".")[0], "base64url").toString();

export function checkSession(session: string, passwordHash: string, secret: string, now = Date.now()): boolean {
  const [, expiresText, signature] = session.split(".");
  const expires = Number(expiresText);
  if (!signature || !(expires > now)) return false;
  const given = Buffer.from(signature, "base64url");
  const expected = sign(claimedEmail(session), expires, passwordHash, secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
