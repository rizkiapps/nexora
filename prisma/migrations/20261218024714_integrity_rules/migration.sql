-- Integrity rules that the Prisma schema language cannot express.

-- 1. Audit log is append-only: reject UPDATE and DELETE at the database level.
CREATE OR REPLACE FUNCTION nexora_audit_logs_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only (% rejected)', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_no_update
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION nexora_audit_logs_immutable();

-- 2. A staff member has at most one open (current) store assignment.
CREATE UNIQUE INDEX "staff_store_assignments_one_open_per_staff"
  ON "staff_store_assignments" ("staff_id")
  WHERE "end_date" IS NULL;

-- 3. An assignment cannot end before it starts.
ALTER TABLE "staff_store_assignments"
  ADD CONSTRAINT "staff_store_assignments_dates_ck"
  CHECK ("end_date" IS NULL OR "end_date" >= "start_date");

-- 4. Prices are never negative.
ALTER TABLE "products"
  ADD CONSTRAINT "products_unit_price_ck" CHECK ("unit_price" >= 0);

-- 5. A store cannot close before it opens.
ALTER TABLE "stores"
  ADD CONSTRAINT "stores_dates_ck"
  CHECK ("closing_date" IS NULL OR "opening_date" IS NULL OR "closing_date" >= "opening_date");
