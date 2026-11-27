import { and, eq } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { upsertCompany, rescore } from "@/lib/companies";
import { MARKETS } from "@/lib/scoring/markets";
import { OVERTURE_ATTRIBUTION, type OverturePlace } from "./overture";

/**
 * Merges Overture places into the CRM: an existing company (same domain, phone, or
 * same name in the same city) only gets its empty fields filled; nothing is overwritten.
 */
export async function applyOverturePlaces(db: DB, ownerId: string, release: string, places: OverturePlace[]) {
  let created = 0;
  let merged = 0;
  for (const b of places) {
    const market = b.countryCode ? MARKETS.find((m) => m.code === b.countryCode) : undefined;
    const explore = `https://explore.overturemaps.org/#17/${b.lat.toFixed(5)}/${b.lon.toFixed(5)}`;
    const r = await upsertCompany(
      db,
      ownerId,
      {
        name: b.name,
        city: b.city,
        country: market?.name ?? b.countryCode,
        countryCode: b.countryCode,
        address: b.address,
        website: b.website ?? undefined,
        phone: b.phone ?? undefined,
        email: b.email ?? undefined,
        facebook: b.facebook ?? undefined,
        instagram: b.instagram ?? undefined,
        linkedin: b.linkedin ?? undefined,
        industryKey: b.sectorKey,
        sector: b.category.replace(/_/g, " "),
        source: "overture",
        sourceRef: b.id,
      },
      { matchName: true },
    );
    if (r.created) created++;
    else merged++;
    const id = r.company.id;
    // One Overture fact per company, so re-importing a file does not pile them up.
    const [had] = await db.select({ id: schema.facts.id }).from(schema.facts).where(and(eq(schema.facts.companyId, id), eq(schema.facts.field, "overture")));
    if (!had) {
      const got = [b.website && "web", b.phone && "teléfono", b.email && "email"].filter(Boolean).join(", ");
      await db.insert(schema.facts).values({
        companyId: id,
        field: "overture",
        value: `${b.category.replace(/_/g, " ")} · confianza ${Math.round(b.confidence * 100)} %${got ? ` · ${got}` : ""}${b.datasets.length ? ` · fuentes: ${b.datasets.join(", ")}` : ""}`,
        status: b.confidence >= 0.8 ? "confirmed" : "estimated",
        sourceUrl: explore,
        sourceLabel: `Overture Maps ${release} (${OVERTURE_ATTRIBUTION})`,
        observedAt: new Date(),
      });
    }
    if (b.email) {
      const email = b.email.toLowerCase();
      const [ex] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(and(eq(schema.contacts.companyId, id), eq(schema.contacts.email, email)));
      if (!ex) await db.insert(schema.contacts).values({ companyId: id, email, emailStatus: "unverified", sourceUrl: explore, sourceLabel: "Overture Maps" });
    }
    await rescore(db, id);
  }
  return { created, merged };
}
