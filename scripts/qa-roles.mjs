// QA: per-role access checks against the running dev server (npm run dev + npm run db).
// Creates short-lived QA users with a session (no password); users who exported keep
// their audit rows (append-only), so they are deactivated instead of deleted.
import "dotenv/config";
import pg from "pg";
import ExcelJS from "exceljs";
import { createHmac, randomBytes } from "node:crypto";

const BASE = "http://localhost:3000";
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const q = async (s, p = []) => (await c.query(s, p)).rows;
const [alpha] = await q(`select id from stores where code='DEMO01'`);
const [bravo] = await q(`select id from stores where code='DEMO02'`);
const [bravoTx] = await q(`select id, invoice_no from transactions where store_id=$1 limit 1`, [bravo.id]);
const made = [];
async function mkUser(role, locale) {
  const [r] = await q(`select id from roles where code=$1`, [role]);
  const id = "qa_" + role.toLowerCase() + "_" + randomBytes(4).toString("hex");
  await q(`insert into users (id,email,name,password_hash,role_id,locale,updated_at) values ($1,$2,$3,'!disabled',$4,$5,now())`, [id, `${id}@qa.local`, `QA ${role}`, r.id, locale]);
  await q(`insert into user_store_access (user_id, store_id) values ($1,$2)`, [id, alpha.id]);
  const token = randomBytes(32).toString("base64url");
  const sid = createHmac("sha256", process.env.SESSION_SECRET).update(token).digest("hex");
  await q(`insert into sessions (id,user_id,expires_at) values ($1,$2,now()+interval '1 hour')`, [sid, id]);
  made.push(id);
  return { cookie: `nx_session=${token}; nx_locale=${locale}` };
}
const get = (u, path) => fetch(BASE + path, { headers: { cookie: u.cookie }, redirect: "manual" });
const results = [];
const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
// Pages stream (loading.tsx), so a redirect during render arrives as status 200 with a
// NEXT_REDIRECT marker in the body instead of a 3xx. Either form counts; the page's own
// content must not be in the body.
const forbidden = async (u, path) => {
  const r = await get(u, path);
  const loc = r.headers.get("location") || "";
  if (r.status >= 300 && r.status < 400) return loc.includes("forbidden") ? true : `redirect ${loc}`;
  const b = await r.text();
  const redirected = /NEXT_REDIRECT[^"]*forbidden/.test(b);
  const leaked = b.includes("<table") || b.includes("DEMO Store Bravo") || b.includes("admin@nexora.local");
  return redirected && !leaked ? true : `status ${r.status} redirect=${redirected} leaked=${leaked}`;
};

try {
  const staff = await mkUser("STAFF", "id");
  for (const p of ["/reports", "/kpi", "/users", "/audit", "/inventory", "/discipline"]) {
    const f = await forbidden(staff, p);
    check(`STAFF blocked from ${p}`, f === true, f === true ? "" : f);
  }
  const st = await (await get(staff, "/settings?tab=business")).text();
  check("STAFF on /settings?tab=business gets no business settings", !st.includes("Aturan bisnis") && !st.includes("business.timezone"));
  check("STAFF can open /sales", (await get(staff, "/sales")).status === 200);
  const ex = await get(staff, "/api/reports/stores?format=xlsx");
  check("STAFF export API refused", ex.status === 403, `status ${ex.status}`);
  const tx = await get(staff, `/sales/${bravoTx.id}`);
  const txBody = await tx.text();
  check("STAFF cannot open another store's invoice", !txBody.includes(bravoTx.invoice_no) && (tx.status === 404 || /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_REDIRECT/.test(txBody)), `status ${tx.status}`);

  const sm = await mkUser("STORE_MANAGER", "en");
  const rp = await get(sm, "/reports?type=stores&period=month");
  const body = await rp.text();
  check("STORE_MANAGER opens reports", rp.status === 200, `status ${rp.status}`);
  check("report UI in English for an English user", body.includes("Store Comparison") && body.includes("Download Excel"));
  check("report shows only the assigned store", body.includes("DEMO Store Alpha") && !body.includes("DEMO Store Bravo"));
  const x = await get(sm, `/api/reports/stores?format=xlsx&store=${bravo.id}`);
  check("export with another store id in the URL is still scoped", x.status === 200, `status ${x.status}`);
  if (x.status === 200) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await x.arrayBuffer());
    const text = wb.worksheets.map((w) => JSON.stringify(w.getSheetValues())).join(" ");
    check("  ... file has Alpha and no Bravo", text.includes("DEMO Store Alpha") && !text.includes("DEMO Store Bravo"));
  }
  for (const p of ["/users", "/audit"]) {
    const f = await forbidden(sm, p);
    check(`STORE_MANAGER blocked from ${p}`, f === true, f === true ? "" : f);
  }
  const tx2 = await get(sm, `/sales/${bravoTx.id}`);
  const tx2Body = await tx2.text();
  check("STORE_MANAGER cannot open another store's invoice", !tx2Body.includes(bravoTx.invoice_no) && (tx2.status === 404 || /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_REDIRECT/.test(tx2Body)), `status ${tx2.status}`);
  const own = await q(`select id, invoice_no from transactions where store_id=$1 limit 1`, [alpha.id]);
  const ownBody = await (await get(sm, `/sales/${own[0].id}`)).text();
  check("STORE_MANAGER can open own store's invoice (control)", ownBody.includes(own[0].invoice_no));
  const audits = await q(`select count(*)::int n from audit_logs where user_id = any($1) and action='EXPORT'`, [made]);
  check("export by QA user was audited", audits[0].n >= 1, `rows ${audits[0].n}`);
} finally {
  // audit_logs is append-only (DB trigger), so QA users that exported keep their audit rows;
  // they are deactivated instead of deleted in that case.
  for (const id of made) {
    await q(`delete from sessions where user_id=$1`, [id]);
    const [{ n }] = await q(`select count(*)::int n from audit_logs where user_id=$1`, [id]);
    if (n === 0) { await q(`delete from user_store_access where user_id=$1`, [id]); await q(`delete from users where id=$1`, [id]); }
    else await q(`update users set is_active=false where id=$1`, [id]);
  }
  await c.end();
}
console.log(results.join("\n"));
