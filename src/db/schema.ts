// Egy Basketball — Postgres schema (Neon), Stage 1 (2026-12-28).
//
// Mirrors the existing domain types in src/types and the imported data in
// src/data/imported. Existing string IDs are kept as primary keys so URLs,
// slugs and cross-references survive the move unchanged. Same-name clubs /
// teams stay distinct records: identity is the ID, never the name.
//
// PRIVACY: persons hold a display name only. Phone numbers, full legal
// names, birth dates and photos of players (many are minors) are never
// stored here. Registration contact details live only in the registration
// tables, behind the dashboard, and are never published; a minor's record
// needs guardianConsent before any public exposure (isPublic / published).

import { sql } from "drizzle-orm";
import {
    boolean,
    date,
    doublePrecision,
    index,
    integer,
    jsonb,
    pgEnum,
    pgTable,
    primaryKey,
    text,
    timestamp,
    uniqueIndex,
    type AnyPgColumn,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Enums (values copied from src/types)
// ---------------------------------------------------------------------------

export const genderEnum = pgEnum("gender", ["female", "male"]);
export const competitionScopeEnum = pgEnum("competition_scope", [
    "regional",
    "national",
    "international",
]);
export const stageTypeEnum = pgEnum("stage_type", [
    "league",
    "group_stage",
    "knockout",
    "placement",
    "two_legged",
    "deciding_match",
]);
export const matchStatusEnum = pgEnum("match_status", [
    "scheduled",
    "live",
    "finished",
    "postponed",
    "cancelled",
    "forfeit",
    "awarded",
    "appeal_pending",
]);
export const courtTypeEnum = pgEnum("court_type", ["indoor", "outdoor"]);
export const playerPositionEnum = pgEnum("player_position", [
    "point_guard",
    "shooting_guard",
    "small_forward",
    "power_forward",
    "center",
]);
export const coachRoleEnum = pgEnum("coach_role", ["head", "assistant"]);
export const adminRoleEnum = pgEnum("admin_role", ["owner", "editor", "viewer"]);
export const registrationStatusEnum = pgEnum("registration_status", [
    "new",
    "pending",
    "contacted",
    "approved",
    "rejected",
]);
export const auditActionEnum = pgEnum("audit_action", ["create", "update", "delete", "reset"]);

// Audit + soft-delete columns for every dashboard-editable entity.
const audit = {
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    // Optimistic-lock counter (Stage 3 data integrity, 2026-12-31):
    // every dashboard write increments it and must present the version
    // it read, so a stale tab cannot silently overwrite a newer save
    // (last-writer-wins) or resurrect a soft-deleted row.
    version: integer("version").notNull().default(1),
};

// ---------------------------------------------------------------------------
// Zones (governorates) — a zone page is a governorate with its regional
// competitions and clubs; no separate invented zone data.
// ---------------------------------------------------------------------------

export const governorates = pgTable("governorates", {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    ...audit,
});

// ---------------------------------------------------------------------------
// Clubs -> Teams (client priority: one club, many interrelated teams)
// ---------------------------------------------------------------------------

export const clubs = pgTable(
    "clubs",
    {
        id: text("id").primaryKey(),
        slug: text("slug").notNull().unique(),
        name: text("name").notNull(),
        nameIsRecorded: boolean("name_is_recorded").notNull().default(true),
        regionLabel: text("region_label"),
        declaredTeamCount: integer("declared_team_count"),
        nameEn: text("name_en"),
        governorateId: text("governorate_id").references(() => governorates.id),
        city: text("city"),
        description: text("description"),
        logoUrl: text("logo_url"),
        sourcePath: text("source_path"),
        ...audit,
    },
    (t) => [index("clubs_governorate_idx").on(t.governorateId), index("clubs_name_idx").on(t.name)],
);

export const teams = pgTable(
    "teams",
    {
        id: text("id").primaryKey(),
        // NOT unique: imported teams repeat per competition (928 slug
        // duplicates in source). Identity is the ID.
        slug: text("slug").notNull(),
        name: text("name").notNull(),
        nameEn: text("name_en"),
        shortName: text("short_name"),
        clubId: text("club_id").references(() => clubs.id),
        country: text("country"),
        squadLabel: text("squad_label"),
        logoUrl: text("logo_url"),
        ...audit,
    },
    (t) => [
        index("teams_club_idx").on(t.clubId),
        index("teams_slug_idx").on(t.slug),
        index("teams_name_idx").on(t.name),
    ],
);

// ---------------------------------------------------------------------------
// Venues
// ---------------------------------------------------------------------------

export const venues = pgTable(
    "venues",
    {
        id: text("id").primaryKey(),
        slug: text("slug").notNull().unique(),
        name: text("name").notNull(),
        address: text("address"),
        area: text("area"),
        governorateId: text("governorate_id")
            .notNull()
            .references(() => governorates.id),
        latitude: doublePrecision("latitude"),
        longitude: doublePrecision("longitude"),
        mapUrl: text("map_url"),
        imageUrl: text("image_url"),
        description: text("description"),
        capacity: integer("capacity"),
        courtType: courtTypeEnum("court_type"),
        surface: text("surface"),
        facilities: jsonb("facilities").$type<string[]>(),
        openingHours: text("opening_hours"),
        ...audit,
    },
    (t) => [index("venues_governorate_idx").on(t.governorateId)],
);

// ---------------------------------------------------------------------------
// Competitions -> Seasons -> Stages -> Groups -> Participations
// ---------------------------------------------------------------------------

export const ageGroups = pgTable("age_groups", {
    code: text("code").primaryKey(),
    label: text("label").notNull(),
});

export const competitions = pgTable(
    "competitions",
    {
        id: text("id").primaryKey(),
        slug: text("slug").notNull(),
        name: text("name").notNull(),
        nameEn: text("name_en"),
        gender: genderEnum("gender").notNull(),
        scope: competitionScopeEnum("scope").notNull(),
        ageGroupCode: text("age_group_code").references(() => ageGroups.code),
        governorateId: text("governorate_id").references(() => governorates.id),
        logoUrl: text("logo_url"),
        description: text("description"),
        ...audit,
    },
    (t) => [
        index("competitions_governorate_idx").on(t.governorateId),
        index("competitions_scope_gender_idx").on(t.scope, t.gender),
        // Partial: a soft-deleted competition must not block reusing its slug.
        uniqueIndex("competitions_slug_uq")
            .on(t.slug)
            .where(sql`${t.deletedAt} is null`),
    ],
);

export const seasons = pgTable(
    "seasons",
    {
        id: text("id").primaryKey(),
        competitionId: text("competition_id")
            .notNull()
            .references(() => competitions.id),
        label: text("label").notNull(),
        startDate: date("start_date"),
        endDate: date("end_date"),
        isCurrent: boolean("is_current").notNull().default(false),
        ...audit,
    },
    (t) => [
        uniqueIndex("seasons_competition_label_uq")
            .on(t.competitionId, t.label)
            .where(sql`${t.deletedAt} is null`),
        index("seasons_competition_idx").on(t.competitionId),
    ],
);

export type ScoringRules = {
    winPoints: number;
    lossPoints: number;
    forfeitPoints: number;
    awardedWinPoints: number;
    awardedLossPoints: number;
};

export const stages = pgTable(
    "stages",
    {
        id: text("id").primaryKey(),
        seasonId: text("season_id")
            .notNull()
            .references(() => seasons.id),
        name: text("name").notNull(),
        type: stageTypeEnum("type").notNull(),
        order: integer("order").notNull(),
        scoringRules: jsonb("scoring_rules").$type<ScoringRules>().notNull(),
        tieBreakers: jsonb("tie_breakers").$type<string[]>().notNull(),
        // Linked league (دوري المرتبط), symmetric self-reference.
        linkedStageId: text("linked_stage_id").references((): AnyPgColumn => stages.id),
        ...audit,
    },
    (t) => [index("stages_season_idx").on(t.seasonId)],
);

export type StandingZone = {
    kind: "champion" | "promotion" | "playoff" | "relegation";
    fromRank: number;
    toRank: number;
    label: string | null;
};

export const groups = pgTable(
    "groups",
    {
        id: text("id").primaryKey(),
        stageId: text("stage_id")
            .notNull()
            .references(() => stages.id),
        name: text("name").notNull(),
        order: integer("order").notNull(),
        zones: jsonb("zones").$type<StandingZone[]>().notNull().default([]),
        isProvisional: boolean("is_provisional").notNull().default(false),
        notes: jsonb("notes").$type<string[]>().notNull().default([]),
        ...audit,
    },
    (t) => [index("groups_stage_idx").on(t.stageId)],
);

export const participations = pgTable(
    "participations",
    {
        id: text("id").primaryKey(),
        groupId: text("group_id")
            .notNull()
            .references(() => groups.id),
        teamId: text("team_id")
            .notNull()
            .references(() => teams.id),
        ...audit,
    },
    (t) => [
        uniqueIndex("participations_group_team_uq")
            .on(t.groupId, t.teamId)
            .where(sql`${t.deletedAt} is null`),
        index("participations_team_idx").on(t.teamId),
    ],
);

// ---------------------------------------------------------------------------
// Matches (+ quarter scores, boxscore)
// ---------------------------------------------------------------------------

export type QuarterScore = { home: number; away: number };

export const matches = pgTable(
    "matches",
    {
        id: text("id").primaryKey(),
        groupId: text("group_id")
            .notNull()
            .references(() => groups.id),
        round: integer("round"),
        homeTeamId: text("home_team_id")
            .notNull()
            .references(() => teams.id),
        awayTeamId: text("away_team_id")
            .notNull()
            .references(() => teams.id),
        venueId: text("venue_id").references(() => venues.id),
        venueName: text("venue_name"),
        startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
        startsAtIsDateOnly: boolean("starts_at_is_date_only").notNull().default(false),
        status: matchStatusEnum("status").notNull().default("scheduled"),
        statusNote: text("status_note"),
        homeScore: integer("home_score"),
        awayScore: integer("away_score"),
        quarterScores: jsonb("quarter_scores").$type<QuarterScore[]>(),
        period: integer("period"),
        postponedTo: timestamp("postponed_to", { withTimezone: true }),
        forfeitedByTeamId: text("forfeited_by_team_id").references(() => teams.id),
        sourceName: text("source_name"),
        sourceUrl: text("source_url"),
        ...audit,
    },
    (t) => [
        index("matches_group_idx").on(t.groupId),
        index("matches_home_team_idx").on(t.homeTeamId),
        index("matches_away_team_idx").on(t.awayTeamId),
        index("matches_starts_at_idx").on(t.startsAt),
        index("matches_status_starts_idx").on(t.status, t.startsAt),
        index("matches_venue_idx").on(t.venueId),
    ],
);

// ---------------------------------------------------------------------------
// Persons, rosters, coaches, boxscore
// Display name only — see privacy note at the top of this file.
// ---------------------------------------------------------------------------

export const persons = pgTable("persons", {
    id: text("id").primaryKey(),
    displayName: text("display_name").notNull(),
    ...audit,
});

export const rosterEntries = pgTable(
    "roster_entries",
    {
        id: text("id").primaryKey(),
        seasonId: text("season_id")
            .notNull()
            .references(() => seasons.id),
        teamId: text("team_id")
            .notNull()
            .references(() => teams.id),
        personId: text("person_id")
            .notNull()
            .references(() => persons.id),
        jerseyNumber: integer("jersey_number"),
        position: playerPositionEnum("position"),
        // False = never expose publicly. Minors additionally need guardian
        // approval recorded before isPublic may become true.
        isPublic: boolean("is_public").notNull().default(false),
        guardianApproved: boolean("guardian_approved").notNull().default(false),
        ...audit,
    },
    (t) => [
        uniqueIndex("roster_season_team_person_uq").on(t.seasonId, t.teamId, t.personId),
        index("roster_team_idx").on(t.teamId),
        index("roster_person_idx").on(t.personId),
    ],
);

export const coachAssignments = pgTable(
    "coach_assignments",
    {
        id: text("id").primaryKey(),
        seasonId: text("season_id")
            .notNull()
            .references(() => seasons.id),
        teamId: text("team_id")
            .notNull()
            .references(() => teams.id),
        personId: text("person_id")
            .notNull()
            .references(() => persons.id),
        role: coachRoleEnum("role").notNull(),
        ...audit,
    },
    (t) => [
        uniqueIndex("coach_season_team_person_role_uq").on(
            t.seasonId,
            t.teamId,
            t.personId,
            t.role,
        ),
        index("coach_team_idx").on(t.teamId),
    ],
);

// One player's line in one match (boxscore / OCR stats). Only published
// sporting numbers; person link optional until identities are confirmed.
export const matchPlayerStats = pgTable(
    "match_player_stats",
    {
        id: text("id").primaryKey(),
        matchId: text("match_id")
            .notNull()
            .references(() => matches.id),
        teamId: text("team_id")
            .notNull()
            .references(() => teams.id),
        personId: text("person_id").references(() => persons.id),
        displayName: text("display_name").notNull(),
        jerseyNumber: integer("jersey_number"),
        minutes: text("minutes"),
        points: integer("points"),
        rebounds: integer("rebounds"),
        assists: integer("assists"),
        steals: integer("steals"),
        blocks: integer("blocks"),
        isPublic: boolean("is_public").notNull().default(false),
        ...audit,
    },
    (t) => [
        index("match_stats_match_idx").on(t.matchId),
        index("match_stats_team_idx").on(t.teamId),
    ],
);

// Editorial picks + fan poll (types already exist in src/types/match.ts).
export const featuredMatches = pgTable("featured_matches", {
    id: text("id").primaryKey(),
    matchId: text("match_id")
        .notNull()
        .references(() => matches.id),
    headline: text("headline"),
    displayFrom: timestamp("display_from", { withTimezone: true }),
    displayUntil: timestamp("display_until", { withTimezone: true }),
    ...audit,
});

export const fanPolls = pgTable("fan_polls", {
    id: text("id").primaryKey(),
    matchId: text("match_id")
        .notNull()
        .unique()
        .references(() => matches.id),
    question: text("question").notNull(),
    opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
    homeVotes: integer("home_votes").notNull().default(0),
    awayVotes: integer("away_votes").notNull().default(0),
    ...audit,
});

// ---------------------------------------------------------------------------
// News, linked to competition / club / team
// ---------------------------------------------------------------------------

export const newsCategories = pgTable("news_categories", {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    ...audit,
});

export const newsArticles = pgTable(
    "news_articles",
    {
        id: text("id").primaryKey(),
        slug: text("slug").notNull().unique(),
        title: text("title").notNull(),
        excerpt: text("excerpt").notNull(),
        body: text("body"),
        categoryId: text("category_id")
            .notNull()
            .references(() => newsCategories.id),
        competitionId: text("competition_id").references(() => competitions.id),
        clubId: text("club_id").references(() => clubs.id),
        teamId: text("team_id").references(() => teams.id),
        imageUrl: text("image_url"),
        publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
        sourceName: text("source_name"),
        sourceUrl: text("source_url"),
        ...audit,
    },
    (t) => [
        index("news_category_idx").on(t.categoryId),
        index("news_competition_idx").on(t.competitionId),
        index("news_club_idx").on(t.clubId),
        index("news_team_idx").on(t.teamId),
        index("news_published_idx").on(t.publishedAt),
    ],
);

// ---------------------------------------------------------------------------
// Registrations — reviewed before publishing. Contact details are private
// dashboard-only data and must never be returned by public queries.
// ---------------------------------------------------------------------------

export const academyRequests = pgTable(
    "academy_requests",
    {
        id: text("id").primaryKey(),
        name: text("name").notNull(),
        age: integer("age").notNull(),
        area: text("area").notNull(),
        groupLabel: text("group_label").notNull(),
        phone: text("phone").notNull(),
        email: text("email"),
        gender: genderEnum("gender"),
        status: registrationStatusEnum("status").notNull().default("new"),
        kind: text("kind").notNull(),
        level: text("level"),
        language: text("language"),
        schedule: text("schedule"),
        notes: text("notes"),
        guardianConsent: boolean("guardian_consent").notNull().default(false),
        fromPublicForm: boolean("from_public_form").notNull().default(false),
        requestedAt: date("requested_at").notNull(),
        reviewedBy: text("reviewed_by"),
        reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
        ...audit,
    },
    (t) => [index("academy_status_idx").on(t.status)],
);

export const opportunityPosts = pgTable(
    "opportunity_posts",
    {
        id: text("id").primaryKey(),
        title: text("title").notNull(),
        kind: text("kind").notNull(),
        governorateId: text("governorate_id").references(() => governorates.id),
        governorateLabel: text("governorate_label"),
        contactName: text("contact_name").notNull(),
        phone: text("phone").notNull(),
        email: text("email"),
        description: text("description").notNull(),
        status: registrationStatusEnum("status").notNull().default("pending"),
        submittedAt: date("submitted_at").notNull(),
        reviewedBy: text("reviewed_by"),
        reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
        ...audit,
    },
    (t) => [index("opportunities_status_idx").on(t.status)],
);

export const playRegistrations = pgTable(
    "play_registrations",
    {
        id: text("id").primaryKey(),
        registeredOn: date("registered_on").notNull(),
        place: text("place").notNull(),
        name: text("name").notNull(),
        phone: text("phone").notNull(),
        ageCategory: text("age_category").notNull(),
        // Structured age in years (Stage 3): the minor/guardian check
        // reads this number, not the free-text category, so Arabic
        // spellings («١٦ سنة», «ناشئين») cannot slip a minor past the
        // publish guard. Null only for legacy rows with no known age;
        // those fail closed (consent required) until corrected.
        ageYears: integer("age_years"),
        level: text("level"),
        note: text("note"),
        noteHidden: boolean("note_hidden").notNull().default(false),
        // Nothing public before review; minors also need guardianConsent.
        published: boolean("published").notNull().default(false),
        guardianConsent: boolean("guardian_consent").notNull().default(false),
        hasPhoto: boolean("has_photo").notNull().default(false),
        heightCm: integer("height_cm"),
        weightKg: integer("weight_kg"),
        places: jsonb("places").$type<string[]>().notNull().default([]),
        missingFields: jsonb("missing_fields").$type<string[]>().notNull().default([]),
        status: registrationStatusEnum("status").notNull().default("pending"),
        reviewedBy: text("reviewed_by"),
        reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
        ...audit,
    },
    (t) => [index("play_registrations_status_idx").on(t.status)],
);

export const generalRegistrations = pgTable("general_registrations", {
    id: text("id").primaryKey(),
    registeredOn: date("registered_on").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    governorateId: text("governorate_id").references(() => governorates.id),
    governorateLabel: text("governorate_label"),
    contact: text("contact").notNull(),
    email: text("email"),
    bio: text("bio"),
    status: registrationStatusEnum("status").notNull().default("pending"),
    ...audit,
});

// ---------------------------------------------------------------------------
// Dashboard users / roles, audit log, media references
// ---------------------------------------------------------------------------

export const adminUsers = pgTable("admin_users", {
    id: text("id").primaryKey(),
    email: text("email").notNull().unique(),
    displayName: text("display_name").notNull(),
    // Hash only, set by the owner at setup time. Never seeded, never logged.
    passwordHash: text("password_hash").notNull(),
    role: adminRoleEnum("role").notNull().default("editor"),
    isActive: boolean("is_active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    ...audit,
});

export const auditLog = pgTable(
    "audit_log",
    {
        id: text("id").primaryKey(),
        at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
        actorId: text("actor_id").references(() => adminUsers.id),
        // Human-readable actor for the shared-password gate (until real
        // per-user accounts land): every dashboard write records WHO the
        // session belonged to, never just what changed.
        actorLabel: text("actor_label"),
        action: auditActionEnum("action").notNull(),
        collection: text("collection"),
        entityId: text("entity_id"),
        label: text("label").notNull(),
    },
    (t) => [index("audit_log_at_idx").on(t.at)],
);

// Stored image paths/URLs (logos, banners, venue photos). Files themselves
// stay in public/ or object storage; this table is the reference registry.
export const mediaAssets = pgTable(
    "media_assets",
    {
        id: text("id").primaryKey(),
        path: text("path").notNull().unique(),
        kind: text("kind").notNull(),
        altText: text("alt_text"),
        entityType: text("entity_type"),
        entityId: text("entity_id"),
        ...audit,
    },
    (t) => [index("media_entity_idx").on(t.entityType, t.entityId)],
);

// ---------------------------------------------------------------------------
// Dashboard content that used to be localStorage-only (2026-12-30):
// aggregate stats pages, banner overrides, poll votes, weekly attendance.
// Applied with `npm run db:migrate` (never db:seed — seed would overwrite
// dashboard edits). Reads must tolerate these tables being absent until
// the push runs, falling back honestly instead of crashing.
// ---------------------------------------------------------------------------

export const statsPages = pgTable(
    "stats_pages",
    {
        id: text("id").primaryKey(),
        slug: text("slug").notNull().unique(),
        title: text("title").notNull(),
        competition: text("competition").notNull().default(""),
        season: text("season").notNull().default(""),
        source: text("source").notNull().default(""),
        updatedLabel: text("updated_label").notNull().default(""),
        published: boolean("published").notNull().default(true),
        ...audit,
    },
    (t) => [index("stats_pages_slug_idx").on(t.slug)],
);

export const statsPageTeams = pgTable(
    "stats_page_teams",
    {
        id: text("id").primaryKey(),
        pageId: text("page_id")
            .notNull()
            .references(() => statsPages.id),
        name: text("name").notNull(),
        sortOrder: integer("sort_order").notNull().default(0),
        ...audit,
    },
    (t) => [index("stats_page_teams_page_idx").on(t.pageId)],
);

export const statsPagePlayers = pgTable(
    "stats_page_players",
    {
        id: text("id").primaryKey(),
        teamId: text("team_id")
            .notNull()
            .references(() => statsPageTeams.id),
        name: text("name").notNull(),
        jersey: text("jersey").notNull().default(""),
        played: integer("played").notNull().default(0),
        minutes: text("minutes").notNull().default(""),
        points: integer("points").notNull().default(0),
        rebounds: integer("rebounds").notNull().default(0),
        assists: integer("assists").notNull().default(0),
        steals: integer("steals").notNull().default(0),
        blocks: integer("blocks").notNull().default(0),
        shooting: text("shooting").notNull().default(""),
        efficiency: doublePrecision("efficiency").notNull().default(0),
        sortOrder: integer("sort_order").notNull().default(0),
        ...audit,
    },
    (t) => [index("stats_page_players_team_idx").on(t.teamId)],
);

/** One row per banner slot: key = "zone:<slug>" | "service:<title>". */
export const bannerOverrides = pgTable("banner_overrides", {
    key: text("key").primaryKey(),
    imageUrl: text("image_url").notNull(),
    ...audit,
});

/**
 * One vote per voter per poll. voter_hash is a salted hash of IP+UA —
 * never the raw IP — used only to stop repeat voting.
 */
export const pollVotes = pgTable(
    "poll_votes",
    {
        id: text("id").primaryKey(),
        pollId: text("poll_id")
            .notNull()
            .references(() => fanPolls.id),
        side: text("side").notNull(),
        voterHash: text("voter_hash").notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [uniqueIndex("poll_votes_unique_idx").on(t.pollId, t.voterHash)],
);

export const weeklyAttendance = pgTable(
    "weekly_attendance",
    {
        id: text("id").primaryKey(),
        place: text("place").notNull(),
        dayLabel: text("day_label").notNull().default(""),
        dateLabel: text("date_label").notNull().default(""),
        coming: integer("coming").notNull().default(0),
        notComing: integer("not_coming").notNull().default(0),
        ...audit,
    },
    (t) => [index("weekly_attendance_place_idx").on(t.place)],
);

// ---------------------------------------------------------------------------
// Admin session revocation + shared login rate limit (Stage 1 hardening,
// 2026-12-31). Sessions are still HMAC-signed cookies, but every issued
// jti is registered here (hashed) so logout / password change actually
// revoke, and login failures are counted atomically in Postgres instead
// of per-process memory that serverless instances each reset.
// ---------------------------------------------------------------------------

export const adminSessions = pgTable(
    "admin_sessions",
    {
        /** SHA-256 hex of the token jti — the raw jti is never stored. */
        jtiHash: text("jti_hash").primaryKey(),
        actorLabel: text("actor_label").notNull(),
        role: adminRoleEnum("role").notNull().default("owner"),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
        /** Sliding expiry (remember-device renews up to the absolute cap). */
        expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
        /** Hard cap: renewal never extends past this instant. */
        absoluteExpiresAt: timestamp("absolute_expires_at", { withTimezone: true }).notNull(),
        revokedAt: timestamp("revoked_at", { withTimezone: true }),
    },
    (t) => [index("admin_sessions_expires_idx").on(t.absoluteExpiresAt)],
);

/**
 * One row per (scope, hashed client key). Incremented with a single
 * atomic upsert so concurrent serverless instances share one counter.
 * The key is a salted hash of the IP — raw IPs are not stored.
 */
export const rateLimitCounters = pgTable(
    "rate_limit_counters",
    {
        scope: text("scope").notNull(),
        keyHash: text("key_hash").notNull(),
        count: integer("count").notNull().default(0),
        windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [primaryKey({ columns: [t.scope, t.keyHash] })],
);

// Re-exported so seed/verification code can iterate tables in FK order.
export const seedTables = {
    governorates,
    ageGroups,
    clubs,
    teams,
    venues,
    competitions,
    seasons,
    stages,
    groups,
    participations,
    matches,
    newsCategories,
    newsArticles,
} as const;

export { primaryKey };

/**
 * One revision counter per whole-collection dashboard content kind
 * (stats / banners / attendance). Those saves replace the whole set,
 * so the optimistic lock is on the collection revision: a stale tab
 * presenting an old revision is refused instead of wiping the newer
 * tab's edits (Stage 3 data integrity, 2026-12-31).
 */
export const contentRevisions = pgTable("content_revisions", {
    kind: text("kind").primaryKey(),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
