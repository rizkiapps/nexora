-- CreateEnum
CREATE TYPE "AssessmentType" AS ENUM ('COMPETENCY', 'APPRAISAL');

-- CreateEnum
CREATE TYPE "GoalStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TrainingStatus" AS ENUM ('ASSIGNED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'ABSENT', 'LEAVE', 'SICK', 'OFF');

-- CreateEnum
CREATE TYPE "DisciplineStage" AS ENUM ('OBSERVATION', 'REPORTED', 'VERIFIED', 'FORMAL_ACTION', 'DISMISSED');

-- CreateEnum
CREATE TYPE "ChecklistStatus" AS ENUM ('ASSIGNED', 'SUBMITTED', 'CORRECTION_REQUESTED', 'APPROVED');

-- CreateEnum
CREATE TYPE "WorkStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('OPENING', 'IN', 'TRANSFER_IN', 'OUT', 'TRANSFER_OUT', 'SALE', 'SALE_REVERSAL', 'ADJUSTMENT');

-- DropIndex
DROP INDEX "sales_targets_unique_key";

-- CreateTable
CREATE TABLE "assessment_criteria" (
    "id" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessment_criteria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competency_assessments" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "store_id" TEXT,
    "type" "AssessmentType" NOT NULL DEFAULT 'COMPETENCY',
    "date" DATE NOT NULL,
    "assessor_id" TEXT,
    "average" DECIMAL(4,2),
    "rating" TEXT,
    "strengths" TEXT,
    "gaps" TEXT,
    "notes" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competency_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_scores" (
    "id" TEXT NOT NULL,
    "assessment_id" TEXT NOT NULL,
    "criterion_id" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT,

    CONSTRAINT "assessment_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "development_goals" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "area" TEXT,
    "title" TEXT NOT NULL,
    "action" TEXT,
    "target_date" DATE,
    "status" "GoalStatus" NOT NULL DEFAULT 'OPEN',
    "evaluation" TEXT,
    "created_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "development_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_records" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "provider" TEXT,
    "date" DATE NOT NULL,
    "hours" DECIMAL(6,2),
    "status" "TrainingStatus" NOT NULL DEFAULT 'ASSIGNED',
    "result" TEXT,
    "created_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coaching_records" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "coach_id" TEXT,
    "topic" TEXT NOT NULL,
    "notes" TEXT,
    "follow_up" TEXT,
    "follow_up_date" DATE,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coaching_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "career_events" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" TEXT NOT NULL,
    "from_value" TEXT,
    "to_value" TEXT,
    "notes" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "career_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "scheduled_start" TEXT,
    "check_in" TEXT,
    "check_out" TEXT,
    "late_minutes" INTEGER NOT NULL DEFAULT 0,
    "break_minutes" INTEGER,
    "leave_type" TEXT,
    "note" TEXT,
    "recorded_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discipline_records" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "stage" "DisciplineStage" NOT NULL DEFAULT 'OBSERVATION',
    "recorded_by_id" TEXT,
    "verified_by_id" TEXT,
    "verified_at" TIMESTAMP(3),
    "formal_action" TEXT,
    "follow_up_action" TEXT,
    "follow_up_due" DATE,
    "evaluation" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "discipline_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploaded_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklist_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_template_items" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "checklist_template_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operational_checklists" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "assignee_id" TEXT,
    "status" "ChecklistStatus" NOT NULL DEFAULT 'ASSIGNED',
    "submitted_by_id" TEXT,
    "submitted_at" TIMESTAMP(3),
    "reviewed_by_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "review_note" TEXT,
    "created_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operational_checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operational_checklist_items" (
    "id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "checked" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,

    CONSTRAINT "operational_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_records" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "area" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "vendor" TEXT,
    "cost" DECIMAL(14,2),
    "status" "WorkStatus" NOT NULL DEFAULT 'OPEN',
    "done_at" DATE,
    "created_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "maintenance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corrective_actions" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "source_id" TEXT,
    "description" TEXT NOT NULL,
    "owner" TEXT,
    "due_date" DATE,
    "status" "WorkStatus" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "closed_at" TIMESTAMP(3),
    "created_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corrective_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" "MovementType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "transaction_id" TEXT,
    "created_by_id" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "min_stock" INTEGER NOT NULL,
    "reorder_qty" INTEGER,

    CONSTRAINT "inventory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assessment_criteria_area_name_key" ON "assessment_criteria"("area", "name");

-- CreateIndex
CREATE INDEX "competency_assessments_staff_id_date_idx" ON "competency_assessments"("staff_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_scores_assessment_id_criterion_id_key" ON "assessment_scores"("assessment_id", "criterion_id");

-- CreateIndex
CREATE INDEX "development_goals_staff_id_status_idx" ON "development_goals"("staff_id", "status");

-- CreateIndex
CREATE INDEX "training_records_staff_id_date_idx" ON "training_records"("staff_id", "date");

-- CreateIndex
CREATE INDEX "coaching_records_staff_id_date_idx" ON "coaching_records"("staff_id", "date");

-- CreateIndex
CREATE INDEX "career_events_staff_id_date_idx" ON "career_events"("staff_id", "date");

-- CreateIndex
CREATE INDEX "attendance_store_id_date_idx" ON "attendance"("store_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_staff_id_date_key" ON "attendance"("staff_id", "date");

-- CreateIndex
CREATE INDEX "discipline_records_staff_id_date_idx" ON "discipline_records"("staff_id", "date");

-- CreateIndex
CREATE INDEX "discipline_records_store_id_stage_idx" ON "discipline_records"("store_id", "stage");

-- CreateIndex
CREATE INDEX "attachments_entity_entity_id_idx" ON "attachments"("entity", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_templates_name_key" ON "checklist_templates"("name");

-- CreateIndex
CREATE INDEX "operational_checklists_store_id_date_idx" ON "operational_checklists"("store_id", "date");

-- CreateIndex
CREATE INDEX "operational_checklists_status_idx" ON "operational_checklists"("status");

-- CreateIndex
CREATE UNIQUE INDEX "operational_checklists_template_id_store_id_date_key" ON "operational_checklists"("template_id", "store_id", "date");

-- CreateIndex
CREATE INDEX "maintenance_records_store_id_status_idx" ON "maintenance_records"("store_id", "status");

-- CreateIndex
CREATE INDEX "corrective_actions_store_id_status_idx" ON "corrective_actions"("store_id", "status");

-- CreateIndex
CREATE INDEX "inventory_movements_store_id_product_id_date_idx" ON "inventory_movements"("store_id", "product_id", "date");

-- CreateIndex
CREATE INDEX "inventory_movements_transaction_id_idx" ON "inventory_movements"("transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_store_id_product_id_key" ON "inventory"("store_id", "product_id");

-- AddForeignKey
ALTER TABLE "competency_assessments" ADD CONSTRAINT "competency_assessments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competency_assessments" ADD CONSTRAINT "competency_assessments_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_scores" ADD CONSTRAINT "assessment_scores_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "competency_assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_scores" ADD CONSTRAINT "assessment_scores_criterion_id_fkey" FOREIGN KEY ("criterion_id") REFERENCES "assessment_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "development_goals" ADD CONSTRAINT "development_goals_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_records" ADD CONSTRAINT "training_records_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_records" ADD CONSTRAINT "coaching_records_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "career_events" ADD CONSTRAINT "career_events_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discipline_records" ADD CONSTRAINT "discipline_records_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discipline_records" ADD CONSTRAINT "discipline_records_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_template_items" ADD CONSTRAINT "checklist_template_items_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "checklist_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_checklists" ADD CONSTRAINT "operational_checklists_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "checklist_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_checklists" ADD CONSTRAINT "operational_checklists_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_checklists" ADD CONSTRAINT "operational_checklists_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_checklist_items" ADD CONSTRAINT "operational_checklist_items_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "operational_checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity rules (hand-written)

ALTER TABLE "assessment_scores" ADD CONSTRAINT "assessment_scores_range_ck" CHECK ("score" BETWEEN 1 AND 5);
ALTER TABLE "competency_assessments" ADD CONSTRAINT "assessments_avg_ck" CHECK ("average" IS NULL OR "average" BETWEEN 1 AND 5);
ALTER TABLE "training_records" ADD CONSTRAINT "training_hours_ck" CHECK ("hours" IS NULL OR "hours" >= 0);

ALTER TABLE "attendance"
  ADD CONSTRAINT "attendance_minutes_ck" CHECK ("late_minutes" >= 0 AND ("break_minutes" IS NULL OR "break_minutes" >= 0)),
  ADD CONSTRAINT "attendance_late_ck" CHECK (("status" = 'LATE') = ("late_minutes" > 0)),
  ADD CONSTRAINT "attendance_time_fmt_ck" CHECK (
    ("check_in" IS NULL OR "check_in" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') AND
    ("check_out" IS NULL OR "check_out" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') AND
    ("scheduled_start" IS NULL OR "scheduled_start" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'));

-- Verification fields exist exactly from VERIFIED onwards; formal action only at FORMAL_ACTION.
ALTER TABLE "discipline_records"
  ADD CONSTRAINT "discipline_verified_ck" CHECK (("stage" IN ('VERIFIED', 'FORMAL_ACTION')) = ("verified_at" IS NOT NULL)),
  ADD CONSTRAINT "discipline_formal_ck" CHECK (("stage" = 'FORMAL_ACTION') = ("formal_action" IS NOT NULL));

ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_ck" CHECK ("size" > 0 AND "size" <= 2097152 AND octet_length("data") = "size");

-- Approved checklists are final.
CREATE OR REPLACE FUNCTION nexora_checklist_approved_final() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'APPROVED' THEN
    RAISE EXCEPTION 'checklist % is approved and cannot be changed', OLD."id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER operational_checklists_approved_final
  BEFORE UPDATE ON "operational_checklists"
  FOR EACH ROW EXECUTE FUNCTION nexora_checklist_approved_final();

ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_cost_ck" CHECK ("cost" IS NULL OR "cost" >= 0);

-- Stock movements: the sign must match the type, and SALE rows always point at their transaction.
ALTER TABLE "inventory_movements"
  ADD CONSTRAINT "movements_sign_ck" CHECK (
    ("type" IN ('OPENING', 'IN', 'TRANSFER_IN', 'SALE_REVERSAL') AND "quantity" > 0) OR
    ("type" IN ('OUT', 'TRANSFER_OUT', 'SALE') AND "quantity" < 0) OR
    ("type" = 'ADJUSTMENT' AND "quantity" <> 0)),
  ADD CONSTRAINT "movements_sale_ref_ck" CHECK (("type" IN ('SALE', 'SALE_REVERSAL')) = ("transaction_id" IS NOT NULL));

-- Movements are a ledger: corrections are new movements, never edits or deletes.
CREATE OR REPLACE FUNCTION nexora_movements_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'inventory_movements is append-only; post an adjustment instead';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER inventory_movements_append_only
  BEFORE UPDATE OR DELETE ON "inventory_movements"
  FOR EACH ROW EXECUTE FUNCTION nexora_movements_append_only();

ALTER TABLE "inventory" ADD CONSTRAINT "inventory_policy_ck" CHECK ("min_stock" >= 0 AND ("reorder_qty" IS NULL OR "reorder_qty" > 0));
