/** Usage: npm run user:create -- <email> <password> [name] */
import { eq } from "drizzle-orm";
import { getDb, schema } from "../src/lib/db";
import { hashPassword } from "../src/lib/auth/password";

async function main() {
  const [email, password, name = "Owner"] = process.argv.slice(2);
  if (!email || !password) throw new Error("Usage: npm run user:create -- <email> <password> [name]");
  const db = await getDb();
  const normalized = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);
  const [ex] = await db.select().from(schema.users).where(eq(schema.users.email, normalized));
  if (ex) await db.update(schema.users).set({ passwordHash, name }).where(eq(schema.users.id, ex.id));
  else await db.insert(schema.users).values({ email: normalized, passwordHash, name, role: "owner" });
  console.log(ex ? "Password updated." : "User created.");
  process.exit(0);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
