import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { verify } from "@/lib/sellbird/signature";
import { applySellbirdEvent } from "@/lib/sellbird/sync";

const Event = z.object({ id: z.string().min(4).max(200), type: z.string(), data: z.record(z.string(), z.unknown()).default({}) });

/** Sellbird webhooks (docs/events.md). Secret: SELLBIRD_WEBHOOK_SECRET (falls back to SELLBIRD_SYNC_SECRET). */
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.SELLBIRD_WEBHOOK_SECRET || process.env.SELLBIRD_SYNC_SECRET;
  if (!verify(secret, raw, req.headers.get("sellbird-signature"))) return NextResponse.json({ error: "bad signature" }, { status: 401 });
  const parsed = Event.safeParse(JSON.parse(raw || "{}"));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const evt = parsed.data;
  if (evt.type === "test.ping") return NextResponse.json({ ok: true });
  const db = await getDb();
  // Sellbird retries with the same id: process each event once.
  const ins = await db.insert(schema.inboundEvents).values({ id: `sellbird:${evt.id}`, source: "sellbird", type: evt.type }).onConflictDoNothing().returning();
  if (!ins.length) return NextResponse.json({ ok: true, duplicate: true });
  const r = await applySellbirdEvent(db, evt);
  return NextResponse.json({ ok: true, ...r });
}
