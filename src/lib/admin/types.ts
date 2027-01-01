// Admin dashboard core types (data + persistence + logic only, no UI).
//
// GET /api/admin/seed announces the mode: "database" (dataset from Neon,
// writes via /api/admin/entities, activity from the audit log) or "local"
// (imported snapshot + a localStorage OVERLAY of upserts/deletes merged
// by mergeDataset in "./repository"). AdminDataset is the shared shape.
//
// PRIVACY: players and coaches are deliberately NOT part of the
// admin dataset — many players are minors, and the dashboard never needs
// person data. Do not add them here. Venues ARE editable (2027-01-01):
// they are public places, not people.

import type {
    Club,
    Competition,
    Governorate,
    Group,
    Match,
    NewsArticle,
    NewsCategory,
    Season,
    Stage,
    Team,
    TeamParticipation,
    Venue,
} from "@/types";

/** Every collection the admin dashboard can view and edit. */
export type AdminDataset = {
    governorates: Governorate[];
    competitions: Competition[];
    seasons: Season[];
    stages: Stage[];
    groups: Group[];
    participations: TeamParticipation[];
    clubs: Club[];
    teams: Team[];
    venues: Venue[];
    matches: Match[];
    newsCategories: NewsCategory[];
    news: NewsArticle[];
};

export type AdminCollection = keyof AdminDataset;

/** One entry of the dashboard's local activity log, newest first. */
export type ActivityEntry = {
    id: string;
    /** ISO 8601 instant of the action. */
    at: string;
    action: "create" | "update" | "delete" | "reset";
    /** Null only for a full reset, which is not tied to one collection. */
    collection: AdminCollection | null;
    /** Null only for a full reset. */
    entityId: string | null;
    /** Human-readable Arabic label, e.g. the entity name at action time. */
    label: string;
    /** Who performed the write (session actor), null for old rows. */
    actor?: string | null;
};

/**
 * The locally stored edits on top of the seed. Upserts hold whole entities
 * (typed as unknown here because one overlay mixes every collection; the
 * merge casts them back per collection). Deletes hold seed entity ids.
 */
export type AdminOverlay = {
    upserts: Partial<Record<AdminCollection, unknown[]>>;
    deletes: Partial<Record<AdminCollection, string[]>>;
    activity: ActivityEntry[];
};
