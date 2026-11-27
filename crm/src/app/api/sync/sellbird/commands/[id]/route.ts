import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { verify } from "@/lib/sellbird/signature";

const Result = z.object({ ok: z.boolean(), result: z.record(z.string(), z.unknown()).optional() });

export async function POST(req: Request, ctx: RouteContext<"/api/sync/sellbird/commands/[id]">) {
  const raw = await req.text();
  if (!verify(process.env.SELLBIRD_SYNC_SECRET, raw, req.headers.get("sellbird-signature"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  const { id } = await ctx.params;
  const body = Result.safeParse(JSON.parse(raw || "{}"));
  if (!body.success || !z.uuid().safeParse(id).success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const db = await getDb();
  await db.update(schema.syncCommands).set({ status: body.data.ok ? "done" : "failed", result: body.data.result ?? {}, doneAt: new Date() }).where(eq(schema.syncCommands.id, id));
  return NextResponse.json({ ok: true });
}
