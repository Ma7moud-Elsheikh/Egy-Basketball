-- Stage 3 data integrity (2026-12-31). Idempotent by design, same as
-- 0001: safe to re-run / safe on a database that already has some of
-- these objects. Adds optimistic-lock version columns, the structured
-- play-registration age, and the content revision counters. Run
-- `npm run db:migrate` BEFORE deploying the Stage 3 code: dashboard
-- reads select the version column.
CREATE TABLE IF NOT EXISTS "content_revisions" (
	"kind" text PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "academy_requests" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_users" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "banner_overrides" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "coach_assignments" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "fan_polls" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "featured_matches" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "general_registrations" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "governorates" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_stats" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "news_articles" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "news_categories" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "opportunity_posts" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "participations" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "persons" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "play_registrations" ADD COLUMN IF NOT EXISTS "age_years" integer;--> statement-breakpoint
ALTER TABLE "play_registrations" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "roster_entries" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "stages" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "stats_page_players" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "stats_page_teams" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "stats_pages" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "weekly_attendance" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
-- Backfill structured age from legacy categories that state an exact
-- age («16 سنة» / «16»). Categories like «تحت 16» stay NULL on purpose:
-- the publish guard fails closed for them until an admin records the
-- exact age or guardian consent. Arabic-Indic digits are normalized.
UPDATE "play_registrations"
SET "age_years" = (regexp_match(
    translate("age_category", '٠١٢٣٤٥٦٧٨٩', '0123456789'),
    '^\s*(\d{1,3})\s*(سنة|سنوات|عام|years?)?\s*$'
))[1]::integer
WHERE "age_years" IS NULL
  AND translate("age_category", '٠١٢٣٤٥٦٧٨٩', '0123456789') ~ '^\s*\d{1,3}\s*(سنة|سنوات|عام|years?)?\s*$';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "academy_requests_created_idx" ON "academy_requests" ("deleted_at", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "opportunity_posts_created_idx" ON "opportunity_posts" ("deleted_at", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "play_registrations_created_idx" ON "play_registrations" ("deleted_at", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "general_registrations_created_idx" ON "general_registrations" ("deleted_at", "created_at" DESC);
