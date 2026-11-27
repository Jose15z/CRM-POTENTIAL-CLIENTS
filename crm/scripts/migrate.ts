/** Applies drizzle/ migrations to DATABASE_URL (production) or the local PGlite DB. */
import { getDb } from "../src/lib/db";
getDb().then(() => { console.log("Migrations applied."); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
