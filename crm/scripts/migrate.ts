/** Applies drizzle/ migrations to DATABASE_URL (production) or the local PGlite DB. */
// Migrations use the direct connection when the provider offers one (Neon: DATABASE_URL_UNPOOLED).
if (process.env.DATABASE_URL_UNPOOLED) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;
process.env.DB_AUTO_MIGRATE = "1";

import("../src/lib/db")
  .then(({ getDb }) => getDb())
  .then(() => {
    console.log("Migrations applied.");
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
