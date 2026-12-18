-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('COMPLETED', 'VOID');

-- CreateEnum
CREATE TYPE "TargetMetric" AS ENUM ('NET_SALES', 'UPT', 'ATV', 'SCR');

-- CreateEnum
CREATE TYPE "TargetScope" AS ENUM ('STORE', 'CATEGORY', 'STAFF');

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "country" CHAR(2),
    "city" TEXT,
    "type" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "invoice_no" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "salesperson_id" TEXT NOT NULL,
    "customer_id" TEXT,
    "customer_country" CHAR(2),
    "customer_city" TEXT,
    "customer_type" TEXT,
    "units" INTEGER NOT NULL,
    "gross_total" DECIMAL(14,2) NOT NULL,
    "discount_total" DECIMAL(14,2) NOT NULL,
    "net_total" DECIMAL(14,2) NOT NULL,
    "status" "TransactionStatus" NOT NULL DEFAULT 'COMPLETED',
    "void_reason" TEXT,
    "voided_at" TIMESTAMP(3),
    "voided_by_id" TEXT,
    "notes" TEXT,
    "created_by_id" TEXT,
    "updated_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_items" (
    "id" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "line_no" INTEGER NOT NULL,
    "product_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "gross" DECIMAL(14,2) NOT NULL,
    "discount" DECIMAL(14,2) NOT NULL,
    "net" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "transaction_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_traffic" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "count" INTEGER NOT NULL,
    "note" TEXT,
    "entered_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daily_traffic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_targets" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "metric" "TargetMetric" NOT NULL,
    "scope" "TargetScope" NOT NULL,
    "category_id" TEXT,
    "staff_id" TEXT,
    "value" DECIMAL(16,4) NOT NULL,
    "created_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_targets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_phone_key" ON "customers"("phone");

-- CreateIndex
CREATE INDEX "transactions_store_id_date_idx" ON "transactions"("store_id", "date");

-- CreateIndex
CREATE INDEX "transactions_date_idx" ON "transactions"("date");

-- CreateIndex
CREATE INDEX "transactions_salesperson_id_date_idx" ON "transactions"("salesperson_id", "date");

-- CreateIndex
CREATE INDEX "transactions_status_idx" ON "transactions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_store_id_invoice_no_key" ON "transactions"("store_id", "invoice_no");

-- CreateIndex
CREATE INDEX "transaction_items_product_id_idx" ON "transaction_items"("product_id");

-- CreateIndex
CREATE INDEX "transaction_items_category_id_idx" ON "transaction_items"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_items_transaction_id_line_no_key" ON "transaction_items"("transaction_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "daily_traffic_store_id_date_key" ON "daily_traffic"("store_id", "date");

-- CreateIndex
CREATE INDEX "sales_targets_store_id_month_idx" ON "sales_targets"("store_id", "month");

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_salesperson_id_fkey" FOREIGN KEY ("salesperson_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_traffic" ADD CONSTRAINT "daily_traffic_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────── Integrity rules (hand-written) ─────────

-- Invoice numbers are unique per store regardless of letter case.
CREATE UNIQUE INDEX "transactions_store_invoice_ci_key"
  ON "transactions" ("store_id", upper("invoice_no"));

-- Line arithmetic: gross = qty × price, 0 ≤ discount ≤ gross, net = gross − discount.
ALTER TABLE "transaction_items"
  ADD CONSTRAINT "transaction_items_qty_ck" CHECK ("quantity" > 0),
  ADD CONSTRAINT "transaction_items_price_ck" CHECK ("unit_price" >= 0),
  ADD CONSTRAINT "transaction_items_gross_ck" CHECK ("gross" = round("quantity" * "unit_price", 2)),
  ADD CONSTRAINT "transaction_items_discount_ck" CHECK ("discount" >= 0 AND "discount" <= "gross"),
  ADD CONSTRAINT "transaction_items_net_ck" CHECK ("net" = "gross" - "discount");

-- Invoice totals are internally consistent.
ALTER TABLE "transactions"
  ADD CONSTRAINT "transactions_units_ck" CHECK ("units" > 0),
  ADD CONSTRAINT "transactions_totals_ck" CHECK ("discount_total" >= 0 AND "net_total" = "gross_total" - "discount_total"),
  ADD CONSTRAINT "transactions_void_ck" CHECK (("status" = 'VOID') = ("voided_at" IS NOT NULL));

-- A voided transaction can never come back or be edited (void is final; corrections = new invoice).
CREATE OR REPLACE FUNCTION nexora_transactions_void_is_final() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'VOID' THEN
    RAISE EXCEPTION 'transaction % is void and cannot be changed', OLD."id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER transactions_void_is_final
  BEFORE UPDATE ON "transactions"
  FOR EACH ROW EXECUTE FUNCTION nexora_transactions_void_is_final();

-- Transactions are never physically deleted.
CREATE OR REPLACE FUNCTION nexora_transactions_no_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'transactions cannot be deleted; void them instead';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER transactions_no_delete
  BEFORE DELETE ON "transactions"
  FOR EACH ROW EXECUTE FUNCTION nexora_transactions_no_delete();

-- Traffic is a non-negative count.
ALTER TABLE "daily_traffic" ADD CONSTRAINT "daily_traffic_count_ck" CHECK ("count" >= 0);

-- Targets: positive, scope fields consistent, and no duplicates (NULLs count as equal).
ALTER TABLE "sales_targets"
  ADD CONSTRAINT "sales_targets_value_ck" CHECK ("value" > 0),
  ADD CONSTRAINT "sales_targets_month_ck" CHECK (extract(day FROM "month") = 1),
  ADD CONSTRAINT "sales_targets_scope_ck" CHECK (
    ("scope" = 'STORE' AND "category_id" IS NULL AND "staff_id" IS NULL) OR
    ("scope" = 'CATEGORY' AND "category_id" IS NOT NULL AND "staff_id" IS NULL) OR
    ("scope" = 'STAFF' AND "staff_id" IS NOT NULL AND "category_id" IS NULL)
  );
CREATE UNIQUE INDEX "sales_targets_unique_key"
  ON "sales_targets" ("store_id", "month", "metric", "scope", "category_id", "staff_id") NULLS NOT DISTINCT;
