-- CreateEnum
CREATE TYPE "VmStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REVISION');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "brand_id" TEXT;

-- CreateTable
CREATE TABLE "brands" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_history" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "category_id" TEXT NOT NULL,
    "net_sales" DECIMAL(14,2) NOT NULL,
    "invoices" INTEGER,
    "units" INTEGER,
    "created_by_id" TEXT,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vm_guides" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "due_date" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vm_guides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vm_submissions" (
    "id" TEXT NOT NULL,
    "guide_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "note" TEXT,
    "status" "VmStatus" NOT NULL DEFAULT 'SUBMITTED',
    "review_note" TEXT,
    "submitted_by_id" TEXT,
    "reviewed_by_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vm_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "brands_code_key" ON "brands"("code");

-- CreateIndex
CREATE UNIQUE INDEX "brands_name_key" ON "brands"("name");

-- CreateIndex
CREATE INDEX "sales_history_month_idx" ON "sales_history"("month");

-- CreateIndex
CREATE UNIQUE INDEX "sales_history_store_id_month_category_id_key" ON "sales_history"("store_id", "month", "category_id");

-- CreateIndex
CREATE INDEX "vm_guides_created_at_idx" ON "vm_guides"("created_at");

-- CreateIndex
CREATE INDEX "vm_submissions_guide_id_idx" ON "vm_submissions"("guide_id");

-- CreateIndex
CREATE INDEX "vm_submissions_store_id_idx" ON "vm_submissions"("store_id");

-- CreateIndex
CREATE INDEX "products_brand_id_idx" ON "products"("brand_id");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_history" ADD CONSTRAINT "sales_history_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_history" ADD CONSTRAINT "sales_history_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vm_submissions" ADD CONSTRAINT "vm_submissions_guide_id_fkey" FOREIGN KEY ("guide_id") REFERENCES "vm_guides"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vm_submissions" ADD CONSTRAINT "vm_submissions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────── Hand-written ─────────

-- The four brands. Products imported from the article master carry their brand
-- name at the start of the description ("Samsonite Red · ...", "American Tourister · ...",
-- "Samsonite · ..."), which fills brand_id for them. Black Label is set by hand.
INSERT INTO "brands" ("id", "code", "name", "sort_order", "updated_at") VALUES
  ('brand_samsonite', 'SAMSONITE', 'Samsonite Original', 1, now()),
  ('brand_black_label', 'BLACK_LABEL', 'Samsonite Black Label', 2, now()),
  ('brand_red', 'RED', 'Samsonite Red', 3, now()),
  ('brand_at', 'AT', 'American Tourister', 4, now())
ON CONFLICT ("code") DO NOTHING;

UPDATE "products" SET "brand_id" = 'brand_red' WHERE "brand_id" IS NULL AND "description" LIKE 'Samsonite Red ·%';
UPDATE "products" SET "brand_id" = 'brand_at' WHERE "brand_id" IS NULL AND "description" LIKE 'American Tourister ·%';
UPDATE "products" SET "brand_id" = 'brand_samsonite' WHERE "brand_id" IS NULL AND "description" LIKE 'Samsonite ·%';

-- Sales history: non-negative figures, month stored as its first day.
ALTER TABLE "sales_history" ADD CONSTRAINT "sales_history_values_ck"
  CHECK ("net_sales" >= 0 AND ("invoices" IS NULL OR "invoices" >= 0) AND ("units" IS NULL OR "units" >= 0));
ALTER TABLE "sales_history" ADD CONSTRAINT "sales_history_month_ck" CHECK (EXTRACT(DAY FROM "month") = 1);

-- Attachments may now be up to 4 MB (PDF display guidelines). Photos are compressed
-- on the device before upload, so they stay far below this.
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_size_ck";
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_ck" CHECK ("size" > 0 AND "size" <= 4194304 AND octet_length("data") = "size");
