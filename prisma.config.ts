import "dotenv/config";
import { defineConfig } from "prisma/config";

// Used by the Prisma CLI only (generate, migrate, seed); the app connects with
// DATABASE_URL in src/lib/db.ts. Migrations need a direct connection: Neon's pooled
// URL can't hold migration locks, so its unpooled URL wins when present.
// No URL at all is allowed so `prisma generate` (postinstall) works on a build
// machine before a database is attached; migrate/seed then fail with a clear error.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  ...(url ? { datasource: { url } } : {}),
});
