// Product master import (Samsonite / American Tourister article list).
//   node scripts/product-import.mjs preview <master.xlsx> <out.xlsx>
//       → writes a review file with a proposed NEXORA category per article
//   node scripts/product-import.mjs import <reviewed.xlsx> <env-file|-> [--apply]
//       → upserts products by SKU (dry run unless --apply), using the
//         "Kategori" column of the reviewed file
// Category is a proposal from brand, line and description keywords; the user
// reviews it before import. Nothing is invented: name = Description, price = RRP.
import "dotenv/config";
import fs from "node:fs";
import ExcelJS from "exceljs";

const CAT_NAME = { TRAVEL: "Travel Collection", BEYOND: "Beyond Travel", BUSINESS: "Business", LADIES: "Ladies", ACCESSORIES: "Accessories Collection", RED: "Samsonite Red" };
const BRAND = { ACR: "American Tourister", SSO: "Samsonite", SLR: "Samsonite Red" };
// Master brand code → NEXORA brand code (brands table).
const BRAND_CODE = { ACR: "AT", SSO: "SAMSONITE", SLR: "RED" };
const val = (x) => (x && typeof x === "object" ? (x.result ?? x.text ?? null) : x);

export function proposeCategory(r) {
  const d = r.desc.toUpperCase(), l = r.line.toUpperCase();
  if (r.brand === "SLR") return ["RED", "brand Samsonite Red"];
  if (/\bACC\b|ACCESSOR|TRAVEL ESSENTIALS/.test(l) || /\b(COVER|TAG|T@G|LOCK|PILLOW|POUCH|KIT|STRAP|BELT|ADAPTE?R|SCALE|ORGANI[SZ]ER|WALLET|PASSPORT|BOTTLE|UMBRELLA|MASK|PACKING CUBES?|CUBES?|TOILETRY|KEYCHAIN|CHARM|PATCH)\b/.test(d)) return ["ACCESSORIES", "aksesori"];
  if (/\b(BUSINESS CASE|MOBILE OFFICE)\b/.test(d) || /MOBILE SOLUTION/.test(l)) return ["BUSINESS", "business"];
  if (/\b(SPINNER|SPIN|UPRIGHT|TROLLEY|DUFFLE|DUFFEL|ROLLING|CABIN|WHEELED|LUGGAGE|SUITCASE|SP\.?|PC SET|SET)\b|\bSP\d/.test(d)) return ["TRAVEL", "koper/travel"];
  if (/\b(BRIEFCASE|LAPTOP|LPT|MESSENGER|PORTFOLIO|WORKBAG)\b/.test(d)) return ["BUSINESS", "laptop/briefcase"];
  if (/\b(WAISTBAG|SLINGBAG|SLINGPACK|TOTEPACK|BODYBAG)\b/.test(d)) return ["BEYOND", "tas harian"];
  if (/\b(TOTE|HANDBAG|CROSSBODY|CROSSOVER|CROSS-OVER|CLUTCH|CLUCTH|SATCHEL|HOBO|BAILHANDLE|BAIL HANDLE)\b/.test(d)) return ["LADIES", "tas wanita"];
  if (/\b(BACKPACK\d*|BPV?\d*|SLING|WAIST|SHOULDER|SHOULDERBAG|BAG|DAYPACK|ROLLTOP)\b/.test(d)) return ["BEYOND", "backpack/tas"];
  return [null, ""];
}

async function readMaster(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  const head = ws.getRow(1).values.slice(1).map((h) => String(val(h) ?? "").trim());
  const col = (name) => head.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const need = ["Brand", "SKU", "Line", "EAN", "Description", "RRP"];
  for (const n of need) if (col(n) < 0) throw new Error(`Kolom "${n}" tidak ada`);
  const rows = [];
  ws.eachRow((r, i) => {
    if (i === 1) return;
    const v = r.values.slice(1).map(val);
    const sku = String(v[col("SKU")] ?? "").trim();
    if (!sku) return;
    rows.push({
      brand: String(v[col("Brand")] ?? "").trim(),
      sku,
      line: String(v[col("Line")] ?? "").trim(),
      ean: v[col("EAN")] == null ? "" : String(v[col("EAN")]),
      material: col("Material") >= 0 && v[col("Material")] != null ? String(v[col("Material")]) : "",
      desc: String(v[col("Description")] ?? "").trim(),
      rrp: Number(v[col("RRP")]),
      kategori: col("Kategori") >= 0 ? String(v[col("Kategori")] ?? "").trim() : "",
    });
  });
  return rows;
}

async function preview(src, out) {
  const rows = await readMaster(src);
  for (const r of rows) [r.cat, r.why] = proposeCategory(r);
  const maj = new Map();
  for (const r of rows) if (r.cat) { const k = r.brand + "|" + r.line; const m = maj.get(k) ?? new Map(); m.set(r.cat, (m.get(r.cat) ?? 0) + 1); maj.set(k, m); }
  for (const r of rows) if (!r.cat) { const m = maj.get(r.brand + "|" + r.line); if (m) { r.cat = [...m].sort((a, b) => b[1] - a[1])[0][0]; r.why = "ikut line " + r.line; } }
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Usulan kategori");
  ws.addRow(["Brand", "SKU", "Line", "EAN", "Material", "Description", "RRP", "Kategori", "Alasan"]).font = { bold: true };
  for (const r of rows) ws.addRow([r.brand, r.sku, r.line, r.ean, r.material, r.desc, r.rrp, r.cat ? CAT_NAME[r.cat] : "", r.why]);
  ws.getColumn(8).eachCell((c, i) => { if (i > 1) c.dataValidation = { type: "list", allowBlank: false, formulae: [`"${Object.values(CAT_NAME).join(",")}"`] }; });
  [6, 12, 16, 16, 10, 52, 12, 22, 22].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: "A1", to: "I1" };
  await wb.xlsx.writeFile(out);
  const counts = {}; for (const r of rows) counts[r.cat ? CAT_NAME[r.cat] : "(kosong)"] = (counts[r.cat ? CAT_NAME[r.cat] : "(kosong)"] ?? 0) + 1;
  console.log(JSON.stringify({ rows: rows.length, counts, empty: rows.filter((r) => !r.cat).map((r) => r.sku + " " + r.desc) }, null, 1));
}

async function doImport(src, envFile, apply) {
  const rows = await readMaster(src);
  const env = envFile === "-" ? process.env : Object.fromEntries(fs.readFileSync(envFile, "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
  const url = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL;
  const { default: pg } = await import("pg");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  const cats = new Map((await c.query("select id, name from categories")).rows.map((x) => [x.name.toLowerCase(), x.id]));
  const brandIds = new Map((await c.query("select id, code from brands")).rows.map((x) => [x.code, x.id]));
  const problems = [];
  const skuRe = /^[A-Za-z0-9._/*+-]+$/;
  const seen = new Set();
  const ok = [];
  for (const r of rows) {
    const sku = r.sku.toUpperCase();
    const catId = cats.get(r.kategori.toLowerCase());
    if (!skuRe.test(sku) || sku.length > 40) problems.push(`${r.sku}: format SKU`);
    else if (seen.has(sku)) problems.push(`${r.sku}: SKU ganda di file`);
    else if (!catId) problems.push(`${r.sku}: kategori "${r.kategori}" tidak dikenal`);
    else if (!(r.rrp >= 0)) problems.push(`${r.sku}: harga`);
    else {
      seen.add(sku);
      const name = (r.desc || `${BRAND[r.brand] ?? r.brand} ${r.line} ${sku}`).slice(0, 160);
      const description = [BRAND[r.brand] ?? r.brand, r.line, r.ean && `EAN ${r.ean}`, r.material && `Material ${r.material}`].filter(Boolean).join(" · ").slice(0, 1000);
      ok.push({ sku, name, catId, price: r.rrp, description, brandId: brandIds.get(BRAND_CODE[r.brand]) ?? null });
    }
  }
  const existing = new Set((await c.query("select sku from products")).rows.map((x) => x.sku));
  const created = ok.filter((p) => !existing.has(p.sku)).length;
  console.log(JSON.stringify({ host: new URL(url).hostname.replace(/^[^.]+/, "***"), fileRows: rows.length, valid: ok.length, create: created, update: ok.length - created, problems: problems.slice(0, 20), problemCount: problems.length, apply }, null, 1));
  if (apply && problems.length === 0) {
    await c.query("BEGIN");
    for (const p of ok) {
      await c.query(
        `INSERT INTO products (id, sku, name, category_id, description, unit_price, brand_id, status, is_demo, created_at, updated_at)
         VALUES ('imp_' || substr(md5(random()::text || $1), 1, 22), $1, $2, $3, $4, $5, $6, 'ACTIVE', false, now(), now())
         ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name, category_id = EXCLUDED.category_id, description = EXCLUDED.description, unit_price = EXCLUDED.unit_price,
           brand_id = COALESCE(EXCLUDED.brand_id, products.brand_id), updated_at = now()`,
        [p.sku, p.name, p.catId, p.description, p.price, p.brandId],
      );
    }
    await c.query(
      `INSERT INTO audit_logs (id, user_id, action, entity, entity_id, after, created_at)
       VALUES ('imp_' || substr(md5(random()::text), 1, 22), NULL, 'CREATE', 'product', 'bulk-import', $1, now())`,
      [JSON.stringify({ via: "scripts/product-import.mjs", file: src.split(/[\\/]/).pop(), created, updated: ok.length - created })],
    );
    await c.query("COMMIT");
    const total = (await c.query("select count(*)::int n from products where not is_demo")).rows[0].n;
    console.log("imported; non-demo products now:", total);
  }
  await c.end();
}

const [cmd, a, b, flag] = process.argv.slice(2);
if (cmd === "preview") await preview(a, b);
else if (cmd === "import") await doImport(a, b, flag === "--apply");
else console.log("usage: preview <master.xlsx> <out.xlsx> | import <reviewed.xlsx> <env-file|-> [--apply]");
