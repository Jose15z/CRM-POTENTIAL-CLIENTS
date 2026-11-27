/**
 * Local worker for jobs Vercel can't run (a real browser):
 *   npm run worker -- audit <companyId>     audit + screenshots
 *   npm run worker -- audit-all [limit]     audit companies with a website and no audit yet
 * Uses the same DATABASE_URL as production, so results show up in the hosted CRM.
 */
import { sql } from "drizzle-orm";
import { getDb } from "../src/lib/db";
import { analyzeCompanyWebsite } from "../src/lib/analysis/pipeline";

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const db = await getDb();
  if (cmd === "audit" && arg) {
    const r = await analyzeCompanyWebsite(db, arg);
    console.log("skipped" in r ? r.skipped : `${r.audit.issues.length} issues, score ${r.score?.total}`);
  } else if (cmd === "audit-all") {
    const rows = (await db.execute(sql`select id, name from companies c where website is not null and do_not_contact = false and not exists (select 1 from site_audits a where a.company_id = c.id) limit ${Number(arg ?? 20)}`)) as unknown as { rows: { id: string; name: string }[] };
    for (const r of rows.rows) {
      try {
        const out = await analyzeCompanyWebsite(db, r.id);
        console.log(r.name, "skipped" in out ? out.skipped : `${out.audit.issues.length} issues`);
      } catch (e) {
        console.log(r.name, "error", (e as Error).message);
      }
      await new Promise((res) => setTimeout(res, 1500)); // polite pacing
    }
  } else {
    console.log("Usage: npm run worker -- audit <companyId> | audit-all [limit]");
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
