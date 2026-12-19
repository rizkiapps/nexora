# NEXORA — Retail Intelligence & Management System

*See Performance. Build Excellence.*

A database-driven retail management web app for store staff, supervisors, store/area managers and management.
Built with Next.js 16 (App Router, Server Functions), TypeScript, Tailwind CSS 4, Prisma 7 and PostgreSQL.

---

## Status by phase

| Phase | Scope | Status |
|---|---|---|
| **1 — Foundation** | Auth & sessions, 6 roles + permission matrix, store scoping, Store Management, Staff Directory with assignment history, Category & Product master, Audit Trail, Settings (theme light/dark, wallpaper, language ID/EN, business rules) | **Done and tested** |
| **2 — Sales Engine** | Invoice entry (multi-SKU, one salesperson, live totals, amount-or-% discount), edit with full history, final void with reason, duplicate-invoice prevention, customer country/city/type, daily traffic entry (zero ≠ not entered), monthly targets (store / category / staff × Net sales, UPT, ATV, SCR) | **Done and tested** |
| **3 — Analytics Engine** | KPI engine (daily, weekly, monthly, quarterly, semester, yearly, custom; fiscal-aware), Executive Dashboard, KPI scorecard & store comparison, LFL with comparable-store rules, category / product / customer / staff analytics with individual scorecards, Notification Center with configurable thresholds | **Done and tested** |
| **4 — People & Operations** | People Development (assessments 1–5, skill gaps, goals, training, coaching, career history), Discipline & Attendance (daily grid, lateness from schedule + grace, monthly recap, 4-stage cases with approval and evidence files), Store Operations (checklist templates, daily runs, review/approval, maintenance, corrective actions), Inventory (append-only stock ledger, period stock, stock analysis, optional sale → stock deduction) | **Done and tested** |
| **5 — Reporting** | Report Center with 9 reports (executive summary, store comparison, sales, categories, products, staff, customers, stock position, attendance), Excel & PDF export (permission-checked and audited), rule-based management insights | **Done and tested** |
| **6 — QA** | 115 automated tests, per-role access checks against the running app, phone layout pass at 375 px on every page, page timings with ~26k demo invoices, guard test for hand-written database rules | **Done** (see "QA results") |

Module pages from later phases are in the navigation and show an honest **"built in Phase N"** state. No screen shows invented numbers.

---

## Run it locally (Windows, macOS, Linux)

Requirements: **Node.js 20+** (tested on 24). No PostgreSQL install needed for development: an embedded PostgreSQL 17 runs from `node_modules`.

```bash
npm install
cp .env.example .env          # then set SESSION_SECRET and SEED_ADMIN_PASSWORD (see the file)

# Terminal 1 — database (keep it running)
npm run db

# Terminal 2
npm run db:deploy             # apply migrations
npm run db:seed               # roles, permissions, categories, first Super Admin (+ DEMO data if SEED_DEMO_DATA=true)
npm run dev                   # http://localhost:3000
```

Sign in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`.

Database files live in `./.pgdata` (git-ignored). Delete that folder to start from an empty database. The cluster is created as UTF-8 (`--encoding=UTF8 --locale=C`) regardless of the Windows locale.

With `SEED_DEMO_DATA=true` the seed also generates ~26,000 **DEMO** invoices (2025-01-01 → yesterday), daily traffic (≈2% of days deliberately left empty) and 2026 store targets, so analytics have realistic history. All rows are `is_demo = true`.

### Scripts

| Script | What it does |
|---|---|
| `npm run db` | Start the embedded PostgreSQL (dev only) |
| `npm run db:migrate` | Create a new migration from schema changes (dev) |
| `npm run db:deploy` | Apply pending migrations (dev and production) |
| `npm run db:seed` | Idempotent seed; safe to re-run |
| `npm test` | Unit tests + database-integrity tests (needs `npm run db` running; uses a separate `nexora_test` database) |
| `npm run typecheck` / `npm run lint` | Static checks |

---

## Deploy (Vercel + Neon PostgreSQL)

GitHub Pages cannot host NEXORA: it needs a server, sessions and a database. Repository: https://github.com/rizkiapps/nexora

1. **Vercel** → *Add New → Project* → import `rizkiapps/nexora` (framework: Next.js, defaults are fine). `vercel.json` pins functions to Singapore (`sin1`).
2. **Database**: in the Vercel project, *Storage → Create → Neon* (region Singapore) and connect it to the project. This sets `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED` (direct, used for migrations).
3. **Environment variables** (Settings → Environment Variables):
   - `SESSION_SECRET` — a fresh random value: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
   - `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` — the first Super Admin (≥ 10 chars, letters and numbers)
   - do **not** set `SEED_DEMO_DATA` (demo data must never reach production)
4. **Deploy** (or *Redeploy*). The `vercel-build` script runs `prisma migrate deploy`, then the seed (idempotent: permissions, roles, settings, categories, criteria, templates, first Super Admin), then `next build`.
5. Sign in, change the Super Admin password in *User Management*, then remove `SEED_ADMIN_PASSWORD` (and `SEED_ADMIN_EMAIL`) from Vercel — the seed skips the admin step once one exists.

Secrets are only read on the server. `.env` is git-ignored; only `.env.example` is committed.

---

## Architecture

```
prisma/
  schema.prisma            data model (Phase 1 tables)
  migrations/              SQL migrations, incl. integrity rules Prisma can't express
  seed.ts                  idempotent seed
scripts/db.ts              embedded PostgreSQL for development
src/
  proxy.ts                 optimistic redirect to /login when no session cookie
  app/
    login/                 sign-in (rate-limited: 5 failures / 15 min per email)
    (app)/                 everything behind sign-in: shell + module pages
    actions/               Server Functions (all writes go through these)
    api/me/wallpaper/      serves the user's custom wallpaper
  lib/
    auth/                  password hashing (Argon2id), DB sessions, current user, permission checks, store scope
    permissions.ts         resource × action catalogue and default role matrix
    audit.ts               append-only audit writer
    settings*.ts           business rules (timezone, week start, fiscal year, KPI conventions, LFL eligibility)
    staff-rules.ts, user-rules.ts, money.ts   pure business rules (unit-tested)
    i18n/                  Indonesian / English dictionaries
  components/              shell (sidebar, theme toggle, user menu) and UI kit
tests/                     vitest: rules + database integrity
```

### Security model
- Passwords: Argon2id. Sessions: random 256-bit token in an `httpOnly`, `SameSite=Lax` cookie; the database stores only its HMAC, so a DB leak cannot be replayed. 7-day sliding expiry; password reset, role change or deactivation ends all of a user's sessions.
- Every page and every Server Function checks the permission on the server. The proxy only redirects; it is not trusted for authorization.
- **Store scope**: Super Admin / Management see all stores; Area Managers see their regions (+ explicit stores); Store Managers, Supervisors and Staff see only stores assigned to them. Queries filter through `storeIdFilter()` / `staffWhere()`.
- A user can only manage users whose role is *below* their own, and can never change their own role.

### Sales rules (Phase 2)
- One invoice = one store + one salesperson + 1..100 line items. The salesperson must have been assigned to that store **on the transaction date** (history-aware).
- Gross = Qty × Unit Price; Net = Gross − Discount (0 ≤ Discount ≤ Gross); invoice totals = sum of lines. Computed in integer cents by `src/lib/sales-calc.ts`, recomputed on the server on every save, and checked again by database constraints.
- Line items keep a snapshot of SKU, product name and **category at sale time**, so later product edits don't rewrite history.
- Invoice numbers are unique per store, case-insensitive. Dates can't be in the future (reporting timezone) or outside the store's open period.
- Edits replace the lines atomically and store before/after in the audit trail. **Void** needs `sales:approve`, requires a reason, is final (DB trigger), and voided invoices are excluded from every total. Transactions can never be deleted (DB trigger).
- Stock deduction on sale is optional (Settings) and only applies to products the store already tracks — see Phase 4.
- Traffic: one count per store per day; an empty day is *not entered*, which is different from 0. SCR shows N/A when traffic is missing or 0.
- Targets: monthly, positive, one per store × month × metric × scope (enforced with `NULLS NOT DISTINCT`).

### Analytics rules (Phase 3)
All figures come from `src/lib/kpi/` and are computed in PostgreSQL from saved records; voided invoices never count.
- **Periods**: week start and fiscal-year start follow Settings. A running period is cut at today and compared with the **same number of days** of the previous period and of the same dates last year (29 Feb → 28 Feb).
- **Ratios from totals**: SCR = transactions ÷ traffic, UPT = units ÷ transactions, ATV = net ÷ transactions, AUR = net ÷ units, EPT = net ÷ traffic (EPT/AUR switchable to gross in Settings). Never an average of daily ratios; a zero denominator shows N/A.
- **Traffic**: SCR and EPT use only days whose traffic was entered (invoices and sales of those days ÷ their traffic); coverage is shown so a missing day is never read as zero visitors.
- **Targets**: monthly targets summed across stores; for a partial period either prorated by days (default) or the full monthly target (Settings). No target → "No target set", never 0%.
- **LFL**: a store is comparable when its opening date is known, it opened ≥ N months (default 12) before the period, it was open for the whole same period last year, it has not closed, and it had sales last year. Excluded stores are listed with the reason. Category LFL uses comparable stores only.
- **Staff**: results are attributed to the salesperson on each invoice; they stay with the person after transfers or deactivation.
- **Products**: "lowest sellers" is a sales ranking only; slow/fast-moving labels come from the stock ledger (Phase 4 inventory analysis).
- **Notifications** are evaluated live from month-to-date data: target achieved, behind target pace (run-rate projection), decline vs last year, low SCR, missing traffic days.

### Operations rules (Phase 4)
- **Attendance**: status and late minutes are recomputed on the server from the scheduled start, check-in and the grace period (Settings); a day that isn't recorded counts as neither present nor absent.
- **Discipline**: OBSERVATION → REPORTED → VERIFIED → FORMAL_ACTION (or DISMISSED). Verify, formal action and dismissal need `discipline:approve` and a reason. Evidence files (PNG/JPEG/WebP/PDF, ≤ 2 MB) are checked by content, stored in the database and served only to users who may see the store.
- **Checklists**: required items must be ticked before submitting; an approved run is final (database trigger).
- **Inventory**: stock on hand is the sum of the append-only movement ledger (database trigger blocks edits and deletes; signs are checked per movement type). A product with no movement is "no data", never assumed in stock. Sales deduct stock only when Settings → *deduct stock on sale* is on **and** the store already tracks that product; voiding or editing an invoice posts a reversal.

### Reporting rules (Phase 5)
- Every report is built once by `src/lib/reports/build.ts` from the same KPI engine as the screens, then rendered to the page, Excel (`exceljs`) and PDF (`jspdf` + `jspdf-autotable`), so the three always match.
- Opening a report needs `reports:view` **and** view on its source module (e.g. stock → `inventory:view`); downloading needs `reports:export`. Store scope always comes from the session. Every download is written to the audit trail (action `EXPORT`, with format, period and row count).
- Excel cells are real numbers with number formats (percentages stored as fractions); missing values are written as "N/A", not 0. Reports covering DEMO stores or transactions carry a DEMO warning in the header.
- Sales vs last year is paired by date (same day / same month / same weekday 52 weeks earlier), not by row position; totals come from the full series.
- Stock position is "as of today" and ignores the period filter (stated in the report).
- **Insights** (`src/lib/reports/insights.ts`) are rules over saved figures: growth vs last year, an exact split of that growth (net = invoices × ATV, ATV = UPT × value per unit), target achievement, LFL, best/weakest store, categories with the largest rupiah gain/loss, conversion and traffic coverage, discount rate. They state what changed, never a cause. They are a structured list, so a later narrative (e.g. AI) layer can rephrase them without adding claims — no AI is used today.
- Known: `npm audit` reports a moderate advisory in `glob` (pulled in by `exceljs` → `archiver`; affects `ignore` patterns we don't use) and one in the `prisma` CLI's `effect` dependency (dev tool only).

### QA results (Phase 6)
- **Tests**: `npm test` — 115 passing (rules, KPI engine, insights, exports, database integrity). A guard test fails if a generated migration ever removes a hand-written trigger or index again: Phase 4's `prisma migrate dev` had silently dropped the one-target-per-month index; it is restored as an expression index (migration `20261218090000_restore_target_unique`), which Prisma's diff leaves alone.
- **Access**: `npm run qa:roles` (needs `npm run db` and `npm run dev`) signs in short-lived QA users and checks that Staff can't open analytics, admin, stock or discipline pages, the export API, or another store's invoice; that a Store Manager's reports and Excel files contain only their stores even with another store id in the URL; that the UI follows the user's language; and that exports are audited. QA users who exported keep their (append-only) audit rows and are left **inactive**.
- **Phones**: every page checked at 375 px with no sideways scrolling: panels and grid items may shrink below their content width, tab rows scroll inside themselves, wide tables scroll inside their card, and the menu drawer is opaque on small screens.
- **Speed** (dev server, ~26k demo invoices): dashboard, KPI, LFL, reports and lists render in about 0.3–1 s; a full-year product PDF takes about 0.25 s.

### Installable app (PWA)
- `src/app/manifest.ts` (name, colours, icons, shortcuts to new sale / dashboard / reports), icons in `public/icons/` (regenerate with `node scripts/make-icons.mjs`), Apple home-screen meta in the root layout.
- `public/sw.js` registers in production builds only. **Pages and API responses are never cached** (they hold one user's business data); only `/offline.html`, icons and hashed `/_next/static` files are. An offline navigation shows `/offline.html`. Behaviour is covered by `tests/sw.test.ts`.
- The proxy lets the manifest, service worker, offline page and icons load without a session. Settings → Appearance has an "Install app" card (install button where the browser supports it, Safari steps on iPhone/iPad).

### Product master import
`scripts/product-import.mjs` loads an article list (columns Brand, SKU, Line, EAN, Description, RRP):
1. `node scripts/product-import.mjs preview master.xlsx review.xlsx` writes a review file with a **proposed** category per article (from brand, line and description keywords; anything unmatched follows the majority of its line). Check or change the *Kategori* column.
2. `node scripts/product-import.mjs import review.xlsx <env-file|-> [--apply]` upserts by SKU (dry run without `--apply`): name = Description, price = RRP, description = brand · line · EAN · material. Re-running updates, never duplicates. One audit row is written per import.

### Batch 2 (December 2026): brands, last-year data, diagnosis, new modules
- **Brands** (Samsonite Original, Samsonite Black Label, Samsonite Red, American Tourister) are a dimension next to the product-type category: managed in Category Management → Brands, set per product, analysed as *Brand contribution*. The migration filled the brand of imported articles from their description.
- **Last year's data** (`sales_history`, Category Management → *Last year's data*): net sales per store × month × category, optional invoices/units, by grid or Excel round trip (`/api/history/template`). For a store-month with history, those figures **replace** that store's transactions of the month everywhere (never double counted); partial months are prorated by day; daily/weekly charts spread a month evenly (`src/lib/kpi/history.ts`). Feeds dashboard, KPI, LFL, categories, notifications and reports. Uses the target permissions.
- **LFL page**: sales this year vs last year on top, comparable stores below; **category LFL** in Category Management analytics.
- **KPI diagnosis** (`src/lib/kpi/diagnosis.ts`): for net sales, SCR, UPT, ATV, AUR and traffic below target (or last year when no target), the rupiah impact from the KPI identities and the actions to take.
- **Staff next action** (`src/lib/staff-actions.ts`) under the staff ranking.
- **People Development**: documentation photos/PDFs per staff (general or linked to a training/coaching), compressed on the device; People and Discipline reports (Excel/PDF) with download buttons on the module pages.
- **About Samsonite** (Administration): the brand-knowledge Word document rendered in the app, downloadable as Word (`public/docs`) and PDF (`/api/about/pdf`). Broken dash characters in the source file were restored.
- **Customer Intelligence & Analytics** (module 13): data-capture quality, identified customers (new / returning / repeat), spending profile per customer type, top customers (phones masked), rule-based insights.
- **Visual Merchandising** (module 14): head office publishes guidelines (photos + PDFs, due date), stores send display photos, head office approves or asks for a revision with a note; Notification Center shows pending, overdue, revision and review items.
- New permissions `visual_merchandising`, `knowledge`. The seed grants permissions that are new in a release to existing roles, without touching older ones. Attachments may be up to 4 MB.
- Phones: store and date filter on one row (calendar button); the "MODUL" heading was removed from the menu.

### Scope cut (19 December 2026): only modules approved by management
Management approved only these, so the code of every other module was removed (it stays in git history, commit `1d84836`):
- **Modules**: 01 Executive Dashboard, 02 Sales Management, 03 KPI & Performance Analytics, 04 Category Management, 05 Product Intelligence.
- **Administration**: Store Management, Staff Directory, User Management, Settings.
- **Removed**: LFL page, Staff Performance, People Development, Discipline & Attendance, Store Operations, Inventory Intelligence, Report Center page, Customer Intelligence, Visual Merchandising, Notification Center, Audit log page, About Samsonite, attachment uploads. Excel/PDF export stays for the executive, stores, sales, categories and products reports.
- **Untouched on purpose**: the database (tables, data, migrations, permissions). Audit rows are still written for every change, and sales still post stock movements, so a module can be brought back without losing history. Some Batch 2 notes above describe removed modules.

### Data integrity rules (enforced in the database)
- `audit_logs` is append-only: a trigger rejects `UPDATE` and `DELETE`.
- Stores, staff, categories and products are **deactivated, never deleted**; foreign keys have no cascade, so a store or category with history cannot be removed.
- A staff member has at most one open (current) store assignment (partial unique index). Transfers close the current assignment the day before the new one starts, so history has no gaps or overlaps and old records keep their original store.
- Unique store codes, employee IDs, SKUs, category codes/names, user emails. Prices are `DECIMAL(14,2)` and never negative.
- Demo rows carry `is_demo = true` and a `DEMO` prefix so they are never confused with real data.

### Business definitions recorded now (used from Phase 2/3)
Stored in `app_settings`, editable in *Settings → Business rules* by Super Admin / Management:
- Reporting timezone (default `Asia/Jakarta`), week start (default Monday), fiscal year start month, currency.
- Net Sales = Qty × Unit Price − Discount; voided invoices are excluded from all KPIs.
- EPT = Net Sales / Traffic, AUR = Net Sales / Units (both configurable).
- Ratios (SCR, UPT, ATV, AUR, EPT) are always computed from period totals, never by averaging daily ratios; a zero denominator shows N/A.
- LFL eligibility: a store is comparable when it was open for the whole equivalent prior period and at least *N* months (default 12) before it.

### Design system
Luxury corporate + subtle Aero glass: Midnight Navy / Sapphire / Champagne Gold / Silver. Glass is used for chrome (sidebar, header, cards); tables, forms and dialogs sit on near-opaque panels so text stays readable on any wallpaper. Light, dark and "match system" themes; six wallpaper presets plus a custom upload (resized in the browser to ≤1920 px).

### Note on Next.js 16 Cache Components
`cacheComponents` is off: every page depends on the signed-in user, so nothing can be prerendered. Next.js plans to make it the default in its next major version; when upgrading, wrap per-user pages in Suspense boundaries or opt them out with `export const instant = false`.
