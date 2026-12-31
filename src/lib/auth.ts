import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { query } from "./db";
import { env } from "./env";
import { checkPassword, checkSession, claimedEmail, createSession, hashPassword, SESSION_SECONDS } from "./session";

const COOKIE = "rla_session";
const MAX_FAILURES = 10;

const options = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_SECONDS,
} as const;

/** The signed-in user's email, or null. Removing the user ends their sessions. */
export const currentUser = cache(async (): Promise<string | null> => {
  const session = (await cookies()).get(COOKIE)?.value;
  if (!session) return null;
  const email = claimedEmail(session);
  const [user] = await query<{ password_hash: string }>("select password_hash from users where email = $1", [email]);
  return user && checkSession(session, user.password_hash, env("SESSION_SECRET")) ? email : null;
});

let decoy: Promise<string> | undefined;

/** Sign in and set the cookie. Unknown emails take as long as wrong passwords. */
export async function startSession(email: string, password: string): Promise<"ok" | "wrong" | "locked"> {
  // Counting the attempt first means parallel guesses cannot slip past the limit.
  const [user] = await query<{ password_hash: string; locked: boolean }>(
    `update users set
       failed_attempts = case when locked_until <= now() then 1 else failed_attempts + 1 end,
       locked_until = case
         when locked_until > now() then locked_until
         when locked_until is null and failed_attempts + 1 > $2 then now() + interval '15 minutes'
       end
     where email = $1
     returning password_hash, coalesce(locked_until > now(), false) as locked`,
    [email, MAX_FAILURES],
  );
  if (user?.locked) return "locked";
  const correct = await checkPassword(password, user?.password_hash ?? (await (decoy ??= hashPassword("decoy"))));
  if (!user || !correct) return "wrong";
  await query("update users set failed_attempts = 0, locked_until = null where email = $1", [email]);
  (await cookies()).set(COOKIE, createSession(email, user.password_hash, env("SESSION_SECRET")), options);
  return "ok";
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export const unauthorized = () => Response.json({ error: "Sign in to continue." }, { status: 401 });
