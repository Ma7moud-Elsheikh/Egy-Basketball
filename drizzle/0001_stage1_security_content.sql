-- Idempotent by design (2026-12-31): the live database was created with
-- `drizzle-kit push`, so `drizzle-kit migrate` must be a safe no-op for
-- objects that already exist and a real creation on a fresh database.
-- Do not remove the IF NOT EXISTS / duplicate_object guards.
CREATE TABLE IF NOT EXISTS "admin_sessions" (
	"jti_hash" text PRIMARY KEY NOT NULL,
	"actor_label" text NOT NULL,
	"role" "admin_role" DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"absolute_expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "banner_overrides" (
	"key" text PRIMARY KEY NOT NULL,
	"image_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "poll_votes" (
	"id" text PRIMARY KEY NOT NULL,
	"poll_id" text NOT NULL,
	"side" text NOT NULL,
	"voter_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "rate_limit_counters" (
	"scope" text NOT NULL,
	"key_hash" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rate_limit_counters_scope_key_hash_pk" PRIMARY KEY("scope","key_hash")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stats_page_players" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"name" text NOT NULL,
	"jersey" text DEFAULT '' NOT NULL,
	"played" integer DEFAULT 0 NOT NULL,
	"minutes" text DEFAULT '' NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"rebounds" integer DEFAULT 0 NOT NULL,
	"assists" integer DEFAULT 0 NOT NULL,
	"steals" integer DEFAULT 0 NOT NULL,
	"blocks" integer DEFAULT 0 NOT NULL,
	"shooting" text DEFAULT '' NOT NULL,
	"efficiency" double precision DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stats_page_teams" (
	"id" text PRIMARY KEY NOT NULL,
	"page_id" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stats_pages" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"competition" text DEFAULT '' NOT NULL,
	"season" text DEFAULT '' NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	"updated_label" text DEFAULT '' NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "stats_pages_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "weekly_attendance" (
	"id" text PRIMARY KEY NOT NULL,
	"place" text NOT NULL,
	"day_label" text DEFAULT '' NOT NULL,
	"date_label" text DEFAULT '' NOT NULL,
	"coming" integer DEFAULT 0 NOT NULL,
	"not_coming" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "competitions" DROP CONSTRAINT IF EXISTS "competitions_slug_unique";--> statement-breakpoint
DROP INDEX IF EXISTS "participations_group_team_uq";--> statement-breakpoint
DROP INDEX IF EXISTS "seasons_competition_label_uq";--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN IF NOT EXISTS "actor_label" text;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_poll_id_fan_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."fan_polls"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "stats_page_players" ADD CONSTRAINT "stats_page_players_team_id_stats_page_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."stats_page_teams"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "stats_page_teams" ADD CONSTRAINT "stats_page_teams_page_id_stats_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."stats_pages"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_sessions_expires_idx" ON "admin_sessions" USING btree ("absolute_expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "poll_votes_unique_idx" ON "poll_votes" USING btree ("poll_id","voter_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stats_page_players_team_idx" ON "stats_page_players" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stats_page_teams_page_idx" ON "stats_page_teams" USING btree ("page_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stats_pages_slug_idx" ON "stats_pages" USING btree ("slug");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "weekly_attendance_place_idx" ON "weekly_attendance" USING btree ("place");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "competitions_slug_uq" ON "competitions" USING btree ("slug") WHERE "competitions"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "participations_group_team_uq" ON "participations" USING btree ("group_id","team_id") WHERE "participations"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "seasons_competition_label_uq" ON "seasons" USING btree ("competition_id","label") WHERE "seasons"."deleted_at" is null;