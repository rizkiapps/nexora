/**
 * Integration tests run against a separate database (<name>_test) on the same
 * server as DATABASE_URL, rebuilt from the migrations on every run.
 * Requires the dev database server to be running (`npm run db`).
 */
import "dotenv/config";
import { execSync } from "node:child_process";
import pg from "pg";

export default async function setup() {
  const base = new URL(process.env.DATABASE_URL!);
  const testDb = `${base.pathname.slice(1)}_test`;
  const admin = new URL(base);
  admin.pathname = "/postgres";

  const c = new pg.Client({ connectionString: admin.toString() });
  await c.connect();
  await c.query(`DROP DATABASE IF EXISTS "${testDb}" WITH (FORCE)`);
  await c.query(`CREATE DATABASE "${testDb}"`);
  await c.end();

  const testUrl = new URL(base);
  testUrl.pathname = `/${testDb}`;
  process.env.TEST_DATABASE_URL = testUrl.toString();
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: testUrl.toString() }, stdio: "pipe" });

  return () => {};
}
