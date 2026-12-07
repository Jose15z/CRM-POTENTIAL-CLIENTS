import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";

// Real Postgres (PGlite) in a temp dir with the real migrations.
process.env.PGLITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "crm-test-"));
process.env.AUTH_SECRET = "t".repeat(40);

const { getDb, schema } = await import("@/lib/db");
const { upsertCompany, rescore } = await import("@/lib/companies");
const { applySyncBatch, applySellbirdEvent, SyncBatch } = await import("@/lib/sellbird/sync");
const { generateOutreach, canSend, markSent } = await import("@/lib/outreach/service");
const { hashPassword, verifyPassword } = await import("@/lib/auth/password");

let ownerId = "";
beforeAll(async () => {
  const db = await getDb();
  const [u] = await db.insert(schema.users).values({ email: "owner@example.com", passwordHash: await hashPassword("correct horse battery"), role: "owner" }).returning();
  ownerId = u.id;
});

describe("auth", () => {
  it("hashes and verifies passwords", async () => {
    const h = await hashPassword("correct horse battery");
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
    await expect(hashPassword("short")).rejects.toThrow();
  });
});

describe("companies", () => {
  it("merges duplicates by domain, phone and name+city without blanking data", async () => {
    const db = await getDb();
    const a = await upsertCompany(db, ownerId, { name: "Example Dental LLC", website: "https://www.exampledental.test", country: "Estados Unidos", city: "Austin" });
    const b = await upsertCompany(db, ownerId, { name: "Example Dental", website: "exampledental.test", phone: "+1 555 000 1111" });
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.company.id).toBe(a.company.id);
    expect(b.company.phone).toBe("+15550001111");
    expect(b.company.country).toBe("Estados Unidos");
    const c = await upsertCompany(db, ownerId, { name: "Other name", phone: "+1 (555) 000-1111" });
    expect(c.company.id).toBe(a.company.id);
  });

  it("scores and persists an explanation", async () => {
    const db = await getDb();
    const { company } = await upsertCompany(db, ownerId, { name: "No Site Clinic", country: "Canadá", city: "Toronto", industryKey: "clinic", websiteStatus: "none", reviewsCount: 120, rating: 4.7 });
    await db.insert(schema.signals).values({ companyId: company.id, code: "NO_WEBSITE_VERIFIED", label: "x", kind: "need", source: "test" });
    const s = await rescore(db, company.id);
    expect(s!.need).toBe(30);
    const [row] = await db.select().from(schema.companies).where(eq(schema.companies.id, company.id));
    expect(row.score).toBe(s!.total);
    expect(row.scoreBreakdown?.reasons.length).toBe(5);
  });
});

describe("outreach guards", () => {
  it("never sends drafts, blocks duplicates and honours do-not-contact", async () => {
    const db = await getDb();
    const { company } = await upsertCompany(db, ownerId, { name: "Guarded Co", country: "Estados Unidos", email: "hello@guarded.test", industryKey: "law", language: "en" });
    await db.insert(schema.contacts).values({ companyId: company.id, email: "owner@guarded.test", emailStatus: "verified", name: "Pat Owner", isPrimary: true });
    await generateOutreach(db, company.id);
    const msgs = await db.select().from(schema.messages).where(eq(schema.messages.companyId, company.id));
    const email = msgs.find((m) => m.channel === "email")!;
    expect(email.status).toBe("draft");
    expect(email.toAddress).toBe("owner@guarded.test");
    expect((await canSend(db, email.id)).ok).toBe(false); // not approved

    await db.update(schema.messages).set({ status: "approved" }).where(eq(schema.messages.id, email.id));
    expect((await canSend(db, email.id)).ok).toBe(true);
    await markSent(db, email.id, "test");
    const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, company.id));
    expect(c.stage).toBe("contacted");

    const follow = msgs.find((m) => m.channel === "followup")!;
    await db.update(schema.messages).set({ status: "approved" }).where(eq(schema.messages.id, follow.id));
    const r = await canSend(db, follow.id);
    expect(r.ok).toBe(false); // same channel within 3 days

    await db.insert(schema.suppressions).values({ kind: "email", value: "owner@guarded.test", reason: "opt_out" });
    await db.update(schema.messages).set({ sentAt: new Date(Date.now() - 10 * 86400_000) }).where(eq(schema.messages.id, email.id));
    const r2 = await canSend(db, follow.id);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.reason).toMatch(/supresión/);
  });
});

describe("Sellbird sync", () => {
  it("imports companies, contacts, signals, sent mail and replies idempotently", async () => {
    const db = await getDb();
    const batch = SyncBatch.parse({
      batchId: "batch-0001",
      companies: [{ id: "sb-c1", name: "Harbor Roofing", domain: "harbor-roofing.test", website: "https://harbor-roofing.test", industry: "Roofing contractor", location: "Denver, CO, United States", updated_at: "2026-11-20 10:00:00" }],
      prospects: [{ id: "sb-p1", company_id: "sb-c1", first_name: "Sam", last_name: "Example", email: "sam@harbor-roofing.test", email_status: "verified", title: "Owner", status: "replied", stage: "talking" }],
      observations: [{ id: "o1", company_id: "sb-c1", signal_code: "HIRING_ROLE", value_text: "Dispatcher" }],
      outbox: [{ id: "ob1", prospect_id: "sb-p1", to_email: "sam@harbor-roofing.test", subject: "Hi", body: "Body", status: "sent", sent_at: "2026-11-21T10:00:00Z", step: 1 }],
      conversations: [{ id: "cv1", prospect_id: "sb-p1", intent: "interested", thread_json: JSON.stringify([{ sender: "sellbird", content: "Hi" }, { sender: "prospect", content: "Sounds good", timestamp: "2026-11-22T10:00:00Z" }]) }],
      suppressions: [{ kind: "email", value: "nope@x.test", reason: "unsubscribe" }],
    });
    await applySyncBatch(db, batch);
    await applySyncBatch(db, { ...batch, batchId: "batch-0002" });
    const [c] = await db.select().from(schema.companies).where(eq(schema.companies.sellbirdId, "sb-c1"));
    expect(c.stage).toBe("follow_up");
    const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.companyId, c.id));
    expect(contacts).toHaveLength(1);
    expect(contacts[0].emailStatus).toBe("verified");
    const acts = await db.select().from(schema.activities).where(eq(schema.activities.companyId, c.id));
    expect(acts.filter((a) => a.type === "email_sent")).toHaveLength(1);
    expect(acts.filter((a) => a.type === "email_received")).toHaveLength(1);
    const sig = await db.select().from(schema.signals).where(eq(schema.signals.companyId, c.id));
    expect(sig.map((s) => s.code)).toContain("HIRING");
  });

  it("an unsubscribe reply stops all contact", async () => {
    const db = await getDb();
    await applySellbirdEvent(db, { id: "evt_1", type: "reply.received", data: { person: { id: "sb-p1", email: "sam@harbor-roofing.test", company: "Harbor Roofing" }, intent: "unsubscribe", text: "Please remove me" } });
    const [c] = await db.select().from(schema.companies).where(eq(schema.companies.sellbirdId, "sb-c1"));
    expect(c.doNotContact).toBe(true);
    expect(c.stage).toBe("lost");
    const sup = await db.select().from(schema.suppressions).where(eq(schema.suppressions.value, "sam@harbor-roofing.test"));
    expect(sup).toHaveLength(1);
  });
});

describe("outreach list", () => {
  it("pages by company so low-score pending drafts stay reachable, and searches by name or address", async () => {
    const { listOutreach } = await import("@/lib/outreach/list");
    const db = await getDb();
    const [u] = await db.insert(schema.users).values({ email: "outreach-list@example.com", passwordHash: "x", role: "owner" }).returning();
    for (let i = 0; i < 5; i++) {
      const { company: co } = await upsertCompany(db, u.id, { name: `List Co ${i}`, country: "Estados Unidos", email: `list${i}@example.com` });
      await db.update(schema.companies).set({ score: 10 * (i + 1) }).where(eq(schema.companies.id, co.id));
      for (let j = 0; j < 2; j++) {
        await db.insert(schema.messages).values({ companyId: co.id, channel: "email", language: "en", toAddress: `list${i}@example.com`, subject: `S${i}.${j}`, body: "Hi", status: "draft", contentHash: `h${i}.${j}` });
      }
    }
    const p1 = await listOutreach(db, u.id, { tab: "pending", page: 1, per: 2 });
    expect(p1.total).toBe(5);
    expect(p1.pages).toBe(3);
    expect(p1.groups.map((g) => g[0].company.name)).toEqual(["List Co 4", "List Co 3"]);
    expect(p1.groups.every((g) => g.length === 2)).toBe(true);
    const p3 = await listOutreach(db, u.id, { tab: "pending", page: 3, per: 2 });
    expect(p3.groups.map((g) => g[0].company.name)).toEqual(["List Co 0"]);
    const beyond = await listOutreach(db, u.id, { tab: "pending", page: 99, per: 2 });
    expect(beyond.page).toBe(3);
    const byAddr = await listOutreach(db, u.id, { tab: "pending", q: "list1@" });
    expect(byAddr.groups.map((g) => g[0].company.name)).toEqual(["List Co 1"]);
    const sent = await listOutreach(db, u.id, { tab: "sent" });
    expect(sent.total).toBe(0);
  });
});
