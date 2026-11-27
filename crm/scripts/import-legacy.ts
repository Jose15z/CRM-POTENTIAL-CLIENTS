/** Usage: npm run import:legacy -- <owner-email>   (imports ../negocios.csv, ../investigacion/**) */
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../src/lib/db";
import { importLegacy } from "../src/lib/importers/legacy";

async function main() {
  const email = (process.argv[2] ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const db = await getDb();
  const [owner] = email
    ? await db.select().from(schema.users).where(eq(schema.users.email, email))
    : await db.select().from(schema.users).limit(1);
  if (!owner) throw new Error("Create the owner first: npm run user:create -- <email> <password>");
  const report = await importLegacy(db, owner.id, path.resolve(process.cwd(), ".."), process.cwd());
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
