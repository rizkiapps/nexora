/**
 * Local development PostgreSQL, run from node_modules (no Windows install needed).
 *
 *   npm run db         start the server and keep it running (Ctrl+C to stop)
 *
 * Data lives in ./.pgdata (git-ignored). Production uses a managed PostgreSQL
 * (Neon, Supabase, RDS...) instead: only DATABASE_URL changes.
 */
import "dotenv/config";
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://nexora:nexora_dev@127.0.0.1:5433/nexora");
const dir = path.resolve(process.cwd(), ".pgdata");
const database = url.pathname.replace(/^\//, "") || "nexora";

const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  port: Number(url.port || 5432),
  persistent: true,
  // UTF-8 regardless of the OS locale (Windows would otherwise pick WIN1252,
  // which can't store names in non-Latin scripts). "C" collation = stable byte order.
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
});

async function main() {
  const fresh = !existsSync(path.join(dir, "PG_VERSION"));
  if (fresh) {
    console.log(`[db] Initialising new cluster in ${dir}`);
    await pg.initialise();
  }
  await pg.start();
  if (fresh) {
    await pg.createDatabase(database);
    console.log(`[db] Created database "${database}"`);
  }
  console.log(`[db] PostgreSQL ready on 127.0.0.1:${url.port} (database "${database}"). Ctrl+C to stop.`);

  const stop = async () => {
    console.log("\n[db] Stopping...");
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch(async (err) => {
  console.error("[db] Failed:", err);
  try {
    await pg.stop();
  } catch {}
  process.exit(1);
});
