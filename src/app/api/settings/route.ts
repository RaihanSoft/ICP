import { currentUser, unauthorized } from "@/lib/auth";
import { getSettings, saveSettings } from "@/lib/db";
import { settingsSchema } from "@/lib/types";

export async function GET() {
  if (!(await currentUser())) return unauthorized();
  return Response.json(await getSettings());
}

export async function PUT(request: Request) {
  if (!(await currentUser())) return unauthorized();
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  await saveSettings(parsed.data);
  return Response.json({ ok: true });
}
