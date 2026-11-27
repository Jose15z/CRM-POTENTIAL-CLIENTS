import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { verify } from "@/lib/sellbird/signature";

/** Bridge polls for work. The request body is signed (it may be "{}"). Commands are handed out once. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verify(process.env.SELLBIRD_SYNC_SECRET, raw, req.headers.get("sellbird-signature"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  const db = await getDb();
  const queued = await db.select().from(schema.syncCommands).where(eq(schema.syncCommands.status, "queued")).orderBy(asc(schema.syncCommands.createdAt)).limit(10);
  for (const c of queued) await db.update(schema.syncCommands).set({ status: "picked", pickedAt: new Date() }).where(eq(schema.syncCommands.id, c.id));
  await db.insert(schema.syncState).values({ key: "sellbird.last_poll", value: { at: new Date().toISOString() } }).onConflictDoUpdate({ target: schema.syncState.key, set: { value: { at: new Date().toISOString() }, updatedAt: new Date() } });
  return NextResponse.json({ commands: queued.map((c) => ({ id: c.id, type: c.type, payload: c.payload })) });
}
