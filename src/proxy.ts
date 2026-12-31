import { NextResponse } from "next/server";

const REQUIRED = ["DATABASE_URL", "SESSION_SECRET"];

/** Explains an unfinished setup. Every page and route checks access itself. */
export function proxy() {
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length === 0) return NextResponse.next();
  return new NextResponse(
    `Setup is not finished. Missing environment variables:\n\n${missing.join("\n")}\n\nAdd them to .env.local, or to the host's settings, then restart. See README.md.\n`,
    { status: 503 },
  );
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
