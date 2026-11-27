import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { verify } from "@/lib/sellbird/signature";
import { SyncBatch, applySyncBatch } from "@/lib/sellbird/sync";

const MAX_BODY = 5_000_000;

/** Bridge → CRM: signed batch of Sellbird data. Replay-protected by batchId. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "payload too large" }, { status: 413 });
  if (!verify(process.env.SELLBIRD_SYNC_SECRET, raw, req.headers.get("sellbird-signature"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  let parsed;
  try {
    parsed = SyncBatch.parse(JSON.parse(raw));
  } catch (e) {
    return NextResponse.json({ error: "invalid payload", detail: String(e).slice(0, 500) }, { status: 400 });
  }
  const db = await getDb();
  const ins = await db.insert(schema.inboundEvents).values({ id: `batch:${parsed.batchId}`, source: "bridge", type: "sync" }).onConflictDoNothing().returning();
  if (!ins.length) return NextResponse.json({ ok: true, duplicate: true });
  const stats = await applySyncBatch(db, parsed);
  return NextResponse.json({ ok: true, stats });
}
