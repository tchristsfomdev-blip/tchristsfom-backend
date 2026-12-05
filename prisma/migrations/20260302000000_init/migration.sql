-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('admin', 'staff');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'invited', 'deactivated');

-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "CertStatus" AS ENUM ('pending', 'draft', 'issued', 'revoked', 'active');

-- CreateEnum
CREATE TYPE "RNr" AS ENUM ('R', 'NR');

-- CreateEnum
CREATE TYPE "TermsStatus" AS ENUM ('draft', 'published');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('verified', 'not_verified', 'unable_to_process');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'invited',
    "password_hash" TEXT,
    "invite_token_hash" TEXT,
    "invite_expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "students" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "student_id" TEXT,
    "date_of_birth" DATE,
    "status" "StudentStatus" NOT NULL DEFAULT 'active',
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certifications" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "default_duration" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_certifications" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "certification_id" TEXT NOT NULL,
    "cpd_ref" TEXT NOT NULL,
    "r_nr" "RNr" NOT NULL,
    "sr_no" INTEGER NOT NULL,
    "duration" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "completion_date" DATE NOT NULL,
    "certificate_no" TEXT NOT NULL,
    "remarks" TEXT,
    "status" "CertStatus" NOT NULL DEFAULT 'pending',
    "issued_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_certifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_events" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "label" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "actor_user_id" TEXT,

    CONSTRAINT "activity_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "terms_versions" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "status" "TermsStatus" NOT NULL DEFAULT 'draft',
    "editor" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "published_at" TIMESTAMP(3),
    "show_on_certificate" BOOLEAN NOT NULL DEFAULT false,
    "show_on_verification" BOOLEAN NOT NULL DEFAULT false,
    "superseded_at" TIMESTAMP(3),

    CONSTRAINT "terms_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "name" TEXT NOT NULL DEFAULT 'Tchrists FoM',
    "logo_url" TEXT,
    "default_cpd_ref" TEXT NOT NULL DEFAULT '',
    "certificate_number_hint" TEXT,
    "signatory_authorised" TEXT NOT NULL DEFAULT '',
    "signatory_academic" TEXT NOT NULL DEFAULT '',
    "signatory_accreditation" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "org_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_events" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "requester_name" TEXT NOT NULL,
    "requester_org" TEXT NOT NULL,
    "requester_email" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "student_id_input" TEXT NOT NULL,
    "status" "VerificationStatus" NOT NULL,
    "ip" TEXT,
    "student_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sr_no_sequence" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "sr_no_sequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_token_hash_idx" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "students_deleted_at_status_idx" ON "students"("deleted_at", "status");

-- Partial unique index: student_id unique among non-deleted (case-insensitive)
CREATE UNIQUE INDEX "students_student_id_lower_unique"
  ON "students" (lower(trim("student_id")))
  WHERE "deleted_at" IS NULL AND "student_id" IS NOT NULL;

CREATE INDEX "students_student_id_lower_idx"
  ON "students" (lower("student_id"));

-- CreateIndex
CREATE UNIQUE INDEX "certifications_title_key" ON "certifications"("title");

-- CreateIndex
CREATE UNIQUE INDEX "student_certifications_certificate_no_key" ON "student_certifications"("certificate_no");

-- CreateIndex
CREATE INDEX "student_certifications_student_id_status_idx" ON "student_certifications"("student_id", "status");

-- CreateIndex
CREATE INDEX "student_certifications_certificate_no_idx" ON "student_certifications"("certificate_no");

-- CreateIndex
CREATE INDEX "activity_events_student_id_at_idx" ON "activity_events"("student_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "terms_versions_version_key" ON "terms_versions"("version");

-- CreateIndex
CREATE UNIQUE INDEX "verification_events_reference_key" ON "verification_events"("reference");

-- CreateIndex
CREATE INDEX "verification_events_created_at_idx" ON "verification_events"("created_at");

-- CreateIndex
CREATE INDEX "verification_events_requester_email_idx" ON "verification_events"("requester_email");

-- CreateIndex
CREATE INDEX "verification_events_ip_idx" ON "verification_events"("ip");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_certifications" ADD CONSTRAINT "student_certifications_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_certifications" ADD CONSTRAINT "student_certifications_certification_id_fkey" FOREIGN KEY ("certification_id") REFERENCES "certifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_events" ADD CONSTRAINT "verification_events_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed sequence row and org settings
INSERT INTO "sr_no_sequence" ("id", "value") VALUES (1, 0);
INSERT INTO "org_settings" ("id", "name", "default_cpd_ref", "signatory_authorised", "signatory_academic", "signatory_accreditation", "updated_at")
VALUES (1, 'Tchrists FoM', '', '', '', '', CURRENT_TIMESTAMP);
