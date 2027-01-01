// Admin dashboard persistence on Neon Postgres (Stage 2).
//
// SERVER ONLY: imports the DB client and schema; never import from a
// client component. When DATABASE_URL is absent the API routes stay in
// local-overlay mode and never reach this module's queries.
//
// Design: the service functions (load / upsert / delete) depend on a
// narrow AdminDbPort, so the logic — validation, delete guard, audit
// entries, soft-delete resurrection, Postgres error mapping — is unit
// tested against an in-memory fake. createDrizzleAdminPort is the thin
// real adapter; writes go through db.batch() because the neon-http
// driver has no interactive transactions, and batch is atomic, so an
// entity write and its audit row land together or not at all.
//
// Deletes are SOFT (deleted_at): rows stay for audit/FK integrity
// (rosters, stats reference dashboard entities) and reads
// filter them out. Stage 3 (2026-12-31): re-saving a soft-deleted id
// from a stale tab is REFUSED (409), never a silent resurrection;
// writes carry an optimistic-lock version so last-writer-wins tab
// races lose loudly instead of losing data; parent references must
// exist and be live; the delete guard counts EVERY referencing table
// (roster, coaches, match stats, featured/polls, registrations,
// media), not just the twelve dashboard collections.

import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getDb, hasDatabaseUrl, type Db } from "@/db";
import * as schema from "@/db/schema";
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
import { ADMIN_COLLECTIONS, parseAdminEntity, type AdminEntity } from "./entity-schemas";
import { applyAdminListQuery, normalizeListSearch, type AdminListQuery } from "./list-query";
import type { ActivityEntry, AdminCollection, AdminDataset } from "./types";

export { hasDatabaseUrl };

/** Error with an HTTP status and an Arabic message safe to show as-is. */
export class AdminDbError extends Error {
    /** Machine-readable cause (e.g. "slug_taken") for field-level UI. */
    readonly code?: string;
    /** Form field the error belongs to, when it is field-specific. */
    readonly field?: string;
    constructor(
        readonly status: number,
        message: string,
        options?: { code?: string; field?: string },
    ) {
        super(message);
        this.name = "AdminDbError";
        this.code = options?.code;
        this.field = options?.field;
    }
}

type Row = Record<string, unknown>;

export type AdminWriteOp =
    | {
          kind: "upsert";
          collection: AdminCollection;
          row: Row;
          /**
           * Optimistic lock: null = create-only (insert, never
           * overwrite an existing row); a number = update only while
           * the stored version still equals it and the row is live.
           * Undefined = legacy internal caller, unconditional upsert.
           */
          expectedVersion?: number | null;
      }
    | {
          kind: "softDelete";
          collection: AdminCollection;
          id: string;
          at: Date;
          expectedVersion?: number | null;
      }
    | { kind: "upsertAgeGroup"; code: string; label: string }
    | {
          kind: "audit";
          entry: {
              id: string;
              action: "create" | "update" | "delete";
              collection: AdminCollection;
              entityId: string;
              label: string;
              actorLabel: string;
              /** admin_users.id when a named account acted (Stage 4). */
              actorId?: string | null;
          };
      };

/**
 * How many live (non-soft-deleted) rows reference one entity, per
 * referencing collection. Only the counts relevant to the deleted
 * collection are queried; the rest stay 0. This is what lets the
 * server-side delete guard run on a handful of COUNT(*) queries
 * (bytes) instead of pulling all twelve tables (~6 MB of Neon
 * transfer) just to check references.
 */
export interface DeleteReferenceCounts {
    competitions: number;
    clubs: number;
    seasons: number;
    stages: number;
    /** Stages whose linkedStageId points at the stage being deleted. */
    linkedStages: number;
    groups: number;
    participations: number;
    teams: number;
    matches: number;
    news: number;
    /** Venues in the governorate (blocks a governorate delete). */
    venues: number;
    /** Roster entries (players) referencing the season/team. */
    roster: number;
    /** Coach assignments referencing the season/team. */
    coaches: number;
    /** Per-match player stats referencing the team/match. */
    matchStats: number;
    /** Featured-match picks referencing the match. */
    featured: number;
    /** Fan polls referencing the match. */
    polls: number;
    /** Registration rows referencing the governorate. */
    registrations: number;
    /** Media-registry rows referencing the entity id. */
    media: number;
}

/** Tables a dashboard entity can point at. */
export type ReferenceTable = AdminCollection;

export interface ParentReference {
    table: ReferenceTable;
    id: string;
    /** Arabic field label for the refusal message. */
    label: string;
}

export type ReferenceState = "live" | "deleted" | "missing";

export interface AdminDbPort {
    /** Non-deleted rows of one collection, in display order. */
    listRows(collection: AdminCollection): Promise<Row[]>;
    /**
     * Reference counts for the delete guard. `participation` carries the
     * (group, team) pair when deleting a participation, whose blocking
     * matches are scoped to that group.
     */
    countDeleteReferences(
        collection: AdminCollection,
        id: string,
        participation?: { groupId: string; teamId: string },
    ): Promise<DeleteReferenceCounts>;
    /** One row by id, INCLUDING soft-deleted (resurrection checks). */
    findRow(collection: AdminCollection, id: string): Promise<Row | null>;
    /** Live/deleted/missing state per parent reference, same order. */
    checkReferences(refs: readonly ParentReference[]): Promise<ReferenceState[]>;
    /** Participation by its unique pair, including soft-deleted. */
    findParticipation(groupId: string, teamId: string): Promise<Row | null>;
    listAgeGroups(): Promise<{ code: string; label: string }[]>;
    /** Newest audit rows first. */
    listAudit(limit: number): Promise<Row[]>;
    /** Applies every op atomically (one Neon batch). */
    writeBatch(ops: AdminWriteOp[]): Promise<void>;
    /**
     * One server-paginated page of a heavy list (Stage 4): search,
     * filters, sort and LIMIT/OFFSET run in Postgres, so a page costs
     * kilobytes of Neon transfer instead of the whole table. Optional
     * so test fakes keep working; the service falls back to listRows.
     */
    listRowsPage?(query: AdminListQuery): Promise<{ rows: Row[]; total: number }>;
    /**
     * COUNT(*) per collection + match status counts + news-per-category
     * counts for the lite seed / overview, without pulling rows.
     */
    dashboardCounts?(): Promise<DashboardCounts>;
}

export type DashboardCounts = {
    /** Heavy collections only; reference counts derive from loaded rows. */
    counts: Partial<Record<AdminCollection, number>>;
    /** Overview buckets: live/upcoming/finished/awaitingResult/total. */
    matchStatusCounts: Record<string, number>;
    newsCategoryCounts: Record<string, number>;
    matchesByMonth: {
        month: string;
        total: number;
        finished: number;
        scheduled: number;
        other: number;
    }[];
};

// ---------------------------------------------------------------------------
// Entity <-> row mapping (pure; round-trip tested for every collection)
// ---------------------------------------------------------------------------

function toIso(value: unknown): string {
    if (value instanceof Date) return value.toISOString();
    return typeof value === "string" ? value : new Date(0).toISOString();
}

function toIsoOrNull(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    return toIso(value);
}

function strOrNull(value: unknown): string | null {
    return typeof value === "string" && value !== "" ? value : null;
}

function numOrNull(value: unknown): number | null {
    return typeof value === "number" ? value : null;
}

/**
 * Domain entity -> table row. `now` stamps created/updated; the adapter
 * excludes created_at from the conflict-update set, so edits keep the
 * original creation time. deleted_at is cleared: saving resurrects.
 */
export function entityToRow(collection: AdminCollection, entity: AdminEntity, now: Date): Row {
    const audit = { createdAt: now, updatedAt: now, deletedAt: null };
    switch (collection) {
        case "governorates": {
            const e = entity as Governorate;
            return { id: e.id, slug: e.slug, name: e.name, ...audit };
        }
        case "competitions": {
            const e = entity as Competition;
            return {
                id: e.id,
                slug: e.slug,
                name: e.name,
                nameEn: e.nameEn,
                gender: e.gender,
                scope: e.scope,
                ageGroupCode: e.ageGroup?.code ?? null,
                governorateId: e.governorateId,
                logoUrl: e.logoUrl,
                description: e.description,
                ...audit,
            };
        }
        case "seasons": {
            const e = entity as Season;
            return {
                id: e.id,
                competitionId: e.competitionId,
                label: e.label,
                startDate: e.startDate,
                endDate: e.endDate,
                isCurrent: e.isCurrent,
                ...audit,
            };
        }
        case "stages": {
            const e = entity as Stage;
            return {
                id: e.id,
                seasonId: e.seasonId,
                name: e.name,
                type: e.type,
                order: e.order,
                scoringRules: e.scoringRules,
                tieBreakers: e.tieBreakers,
                linkedStageId: e.linkedStageId,
                ...audit,
            };
        }
        case "groups": {
            const e = entity as Group;
            return {
                id: e.id,
                stageId: e.stageId,
                name: e.name,
                order: e.order,
                zones: e.zones,
                isProvisional: e.isProvisional,
                notes: e.notes,
                ...audit,
            };
        }
        case "participations": {
            const e = entity as TeamParticipation;
            return { id: e.id, groupId: e.groupId, teamId: e.teamId, ...audit };
        }
        case "clubs": {
            const e = entity as Club;
            // sourcePath is deliberately absent: it is import provenance,
            // preserved on update and null for dashboard-created clubs.
            return {
                id: e.id,
                slug: e.slug,
                name: e.name,
                nameIsRecorded: e.nameIsRecorded,
                regionLabel: e.regionLabel,
                declaredTeamCount: e.declaredTeamCount,
                nameEn: e.nameEn,
                governorateId: e.governorateId,
                city: e.city,
                description: e.description,
                logoUrl: e.logoUrl,
                ...audit,
            };
        }
        case "teams": {
            const e = entity as Team;
            return {
                id: e.id,
                slug: e.slug,
                name: e.name,
                nameEn: e.nameEn,
                shortName: e.shortName,
                clubId: e.clubId,
                country: e.country,
                squadLabel: e.squadLabel,
                logoUrl: e.logoUrl,
                ...audit,
            };
        }
        case "venues": {
            const e = entity as Venue;
            return {
                id: e.id,
                slug: e.slug,
                name: e.name,
                // "" (unknown) is stored as null, like the seed did.
                address: e.address?.trim() ? e.address.trim() : null,
                area: e.area,
                governorateId: e.governorateId,
                latitude: e.latitude,
                longitude: e.longitude,
                mapUrl: e.mapUrl,
                imageUrl: e.imageUrl ?? null,
                description: e.description ?? null,
                capacity: e.capacity ?? null,
                courtType: e.courtType ?? null,
                surface: e.surface ?? null,
                facilities: e.facilities ?? [],
                openingHours: e.openingHours ?? null,
                ...audit,
            };
        }
        case "matches": {
            const e = entity as Match;
            return {
                id: e.id,
                groupId: e.groupId,
                round: e.round,
                homeTeamId: e.homeTeamId,
                awayTeamId: e.awayTeamId,
                venueId: e.venueId,
                venueName: e.venueName,
                startsAt: new Date(e.startsAt),
                startsAtIsDateOnly: e.startsAtIsDateOnly,
                status: e.status,
                statusNote: e.statusNote,
                homeScore: e.homeScore,
                awayScore: e.awayScore,
                quarterScores: e.quarterScores,
                period: e.period,
                postponedTo: e.postponedTo ? new Date(e.postponedTo) : null,
                forfeitedByTeamId: e.forfeitedByTeamId,
                sourceName: e.sourceName,
                sourceUrl: e.sourceUrl,
                ...audit,
            };
        }
        case "newsCategories": {
            const e = entity as NewsCategory;
            return { id: e.id, slug: e.slug, name: e.name, ...audit };
        }
        case "news": {
            const e = entity as NewsArticle;
            return {
                id: e.id,
                slug: e.slug,
                title: e.title,
                excerpt: e.excerpt,
                body: e.body,
                categoryId: e.categoryId,
                competitionId: e.competitionId,
                clubId: e.clubId,
                teamId: e.teamId,
                imageUrl: e.imageUrl,
                publishedAt: new Date(e.publishedAt),
                sourceName: e.sourceName,
                sourceUrl: e.sourceUrl,
                ...audit,
            };
        }
    }
}

/** Table row -> domain entity (audit columns dropped, dates to ISO). */
export function rowToEntity(
    collection: AdminCollection,
    row: Row,
    ageGroupsByCode: ReadonlyMap<string, string> = new Map(),
): AdminEntity {
    const entity = rowToEntityFields(collection, row, ageGroupsByCode);
    // The optimistic-lock version rides along when the row carries it
    // (dashboard reads select it; pure mapping tests may not). The
    // provider sends it back as expectedVersion on the next save.
    return typeof row.version === "number"
        ? ({ ...entity, version: row.version } as unknown as AdminEntity)
        : entity;
}

function rowToEntityFields(
    collection: AdminCollection,
    row: Row,
    ageGroupsByCode: ReadonlyMap<string, string>,
): AdminEntity {
    switch (collection) {
        case "governorates":
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
            } satisfies Governorate;
        case "competitions": {
            const code = strOrNull(row.ageGroupCode);
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
                nameEn: strOrNull(row.nameEn),
                gender: row.gender as Competition["gender"],
                scope: row.scope as Competition["scope"],
                ageGroup: code ? { code, label: ageGroupsByCode.get(code) ?? code } : null,
                governorateId: strOrNull(row.governorateId),
                logoUrl: strOrNull(row.logoUrl),
                description: strOrNull(row.description),
            } satisfies Competition;
        }
        case "seasons":
            return {
                id: row.id as string,
                competitionId: row.competitionId as string,
                label: row.label as string,
                startDate: strOrNull(row.startDate)?.slice(0, 10) ?? null,
                endDate: strOrNull(row.endDate)?.slice(0, 10) ?? null,
                isCurrent: row.isCurrent === true,
            } satisfies Season;
        case "stages":
            return {
                id: row.id as string,
                seasonId: row.seasonId as string,
                name: row.name as string,
                type: row.type as Stage["type"],
                order: row.order as number,
                scoringRules: row.scoringRules as Stage["scoringRules"],
                tieBreakers: (row.tieBreakers ?? []) as Stage["tieBreakers"],
                linkedStageId: strOrNull(row.linkedStageId),
            } satisfies Stage;
        case "groups":
            return {
                id: row.id as string,
                stageId: row.stageId as string,
                name: row.name as string,
                order: row.order as number,
                zones: (row.zones ?? []) as Group["zones"],
                isProvisional: row.isProvisional === true,
                notes: (row.notes ?? []) as string[],
            } satisfies Group;
        case "participations":
            return {
                id: row.id as string,
                groupId: row.groupId as string,
                teamId: row.teamId as string,
            } satisfies TeamParticipation;
        case "clubs":
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
                nameIsRecorded: row.nameIsRecorded !== false,
                regionLabel: strOrNull(row.regionLabel),
                declaredTeamCount: numOrNull(row.declaredTeamCount),
                nameEn: strOrNull(row.nameEn),
                governorateId: strOrNull(row.governorateId),
                city: strOrNull(row.city),
                description: strOrNull(row.description),
                logoUrl: strOrNull(row.logoUrl),
            } satisfies Club;
        case "teams":
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
                nameEn: strOrNull(row.nameEn),
                shortName: strOrNull(row.shortName),
                clubId: strOrNull(row.clubId),
                country: strOrNull(row.country),
                squadLabel: strOrNull(row.squadLabel),
                logoUrl: strOrNull(row.logoUrl),
            } satisfies Team;
        case "venues":
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
                address: strOrNull(row.address) ?? "",
                area: strOrNull(row.area),
                governorateId: row.governorateId as string,
                latitude: numOrNull(row.latitude),
                longitude: numOrNull(row.longitude),
                mapUrl: strOrNull(row.mapUrl),
                imageUrl: strOrNull(row.imageUrl),
                description: strOrNull(row.description),
                capacity: numOrNull(row.capacity),
                courtType: (strOrNull(row.courtType) as Venue["courtType"]) ?? null,
                surface: strOrNull(row.surface),
                facilities: Array.isArray(row.facilities)
                    ? (row.facilities as string[])
                    : [],
                openingHours: strOrNull(row.openingHours),
            } satisfies Venue;
        case "matches":
            return {
                id: row.id as string,
                groupId: row.groupId as string,
                round: numOrNull(row.round),
                homeTeamId: row.homeTeamId as string,
                awayTeamId: row.awayTeamId as string,
                venueId: strOrNull(row.venueId),
                venueName: strOrNull(row.venueName),
                startsAt: toIso(row.startsAt),
                startsAtIsDateOnly: row.startsAtIsDateOnly === true,
                status: row.status as Match["status"],
                statusNote: strOrNull(row.statusNote),
                homeScore: numOrNull(row.homeScore),
                awayScore: numOrNull(row.awayScore),
                quarterScores: (row.quarterScores ?? null) as Match["quarterScores"],
                period: numOrNull(row.period),
                postponedTo: toIsoOrNull(row.postponedTo),
                forfeitedByTeamId: strOrNull(row.forfeitedByTeamId),
                sourceName: strOrNull(row.sourceName),
                sourceUrl: strOrNull(row.sourceUrl),
                updatedAt: toIso(row.updatedAt),
            } satisfies Match;
        case "newsCategories":
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
            } satisfies NewsCategory;
        case "news":
            return {
                id: row.id as string,
                slug: row.slug as string,
                title: row.title as string,
                excerpt: row.excerpt as string,
                body: strOrNull(row.body),
                categoryId: row.categoryId as string,
                competitionId: strOrNull(row.competitionId),
                clubId: strOrNull(row.clubId),
                teamId: strOrNull(row.teamId),
                imageUrl: strOrNull(row.imageUrl),
                publishedAt: toIso(row.publishedAt),
                sourceName: strOrNull(row.sourceName),
                sourceUrl: strOrNull(row.sourceUrl),
            } satisfies NewsArticle;
    }
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

function sanitizeLabel(label: unknown, fallback: string): string {
    return typeof label === "string" && label.trim() ? label.trim().slice(0, 300) : fallback;
}

/** Postgres error code, walking the cause chain (Neon wraps errors). */
function pgErrorCode(error: unknown): string | null {
    let current: unknown = error;
    for (let depth = 0; depth < 5 && current; depth += 1) {
        const code = (current as { code?: unknown }).code;
        if (typeof code === "string") return code;
        current = (current as { cause?: unknown }).cause;
    }
    return null;
}

/** Postgres constraint/index name, walking the cause chain. */
function pgErrorConstraint(error: unknown): string | null {
    let current: unknown = error;
    for (let depth = 0; depth < 5 && current; depth += 1) {
        const constraint = (current as { constraint?: unknown }).constraint;
        if (typeof constraint === "string" && constraint) return constraint;
        // Some drivers only embed it in detail/message text.
        const text = `${(current as { detail?: unknown }).detail ?? ""} ${
            current instanceof Error ? current.message : ""
        }`;
        const named = text.match(/"([a-z0-9_]+(?:_uq|_unique|_pkey))"/i);
        if (named) return named[1];
        current = (current as { cause?: unknown }).cause;
    }
    return null;
}

/**
 * Map a write failure to an Arabic AdminDbError. Unique violations
 * (23505) are distinguished by constraint name (Phase 2): a duplicate
 * slug, a duplicate participation and a duplicate season label each
 * get their own message + structured code/field, instead of one vague
 * «slug أو ارتباط فريد» — or worse, the stale-tab message the old
 * target-less onConflictDoNothing produced by swallowing the conflict.
 */
export function mapWriteError(
    error: unknown,
    context?: { slug?: string },
): AdminDbError {
    const code = pgErrorCode(error);
    if (code === "23505") {
        const constraint = pgErrorConstraint(error) ?? "";
        if (/slug/.test(constraint)) {
            const slug = context?.slug?.trim();
            return new AdminDbError(
                409,
                slug
                    ? `الرابط المختصر «${slug}» مستخدم أصلًا في عنصر تاني. جرّب «${slug}-2» أو غيّره وحاول مرة أخرى.`
                    : "الرابط المختصر (slug) مستخدم أصلًا في عنصر تاني. غيّره وحاول مرة أخرى.",
                { code: "slug_taken", field: "slug" },
            );
        }
        if (/participations_group_team/.test(constraint)) {
            return new AdminDbError(
                409,
                "الفريق ده مشارك أصلًا في المجموعة دي، فمش ممكن إضافة المشاركة مرتين.",
                { code: "participation_duplicate", field: "teamId" },
            );
        }
        if (/seasons_competition_label/.test(constraint)) {
            return new AdminDbError(
                409,
                "فيه موسم بنفس الاسم مسجل أصلًا للبطولة دي. غيّر اسم الموسم أو عدّل الموسم الموجود.",
                { code: "season_duplicate", field: "label" },
            );
        }
        return new AdminDbError(
            409,
            "فيه عنصر تاني مستخدم نفس القيمة الفريدة (رابط مختصر أو ارتباط مكرر). راجع البيانات وحاول مرة أخرى.",
            { code: "unique_violation" },
        );
    }
    if (code === "23503") {
        return new AdminDbError(
            409,
            "العنصر مرتبط ببيانات غير موجودة في قاعدة البيانات (محافظة/نادٍ/فريق/مجموعة محذوفة أو غير مسجلة). حدّث الصفحة وراجع الارتباطات.",
        );
    }
    if (code === "23502") {
        return new AdminDbError(
            400,
            "فيه حقل مطلوب ناقص في البيانات المرسلة. راجع الحقول المطلوبة وحاول مرة أخرى.",
        );
    }
    if (code === "22P02" || code === "22007" || code === "22008") {
        return new AdminDbError(
            400,
            "فيه قيمة بصيغة غير صالحة (تاريخ أو رقم). راجع الحقول وحاول مرة أخرى.",
        );
    }
    if (code === "42P01") {
        return new AdminDbError(
            502,
            "فيه جداول ناقصة في قاعدة البيانات. شغّل npm run db:migrate ثم حاول مرة أخرى.",
        );
    }
    const text = error instanceof Error ? `${error.name} ${error.message}` : "";
    if (/timeout|timed out|ETIMEDOUT|ECONNRESET|fetch failed|network/i.test(text)) {
        return new AdminDbError(
            502,
            "قاعدة البيانات ما ردتش في الوقت المسموح (ممكن تكون نايمة وبتقوم). التعديل لم يُحفظ — استنى ثواني وحاول مرة أخرى.",
        );
    }
    return new AdminDbError(
        502,
        "تعذّر الحفظ في قاعدة البيانات. التعديل لم يُحفظ — حاول مرة أخرى، ولو استمرت المشكلة راجع اتصال قاعدة البيانات.",
    );
}

/**
 * Is this database failure worth retrying, or will it fail identically
 * every time? Retrying a permanent failure (exhausted Neon transfer
 * quota, bad credentials, missing tables) re-pulls the whole dataset
 * per attempt for nothing — on the free tier that quota is the scarce
 * resource — so only genuinely transient failures retry: a sleeping
 * Neon compute waking up, a reset/timed-out connection, a server that
 * is still starting (57P03), connection-class SQLSTATEs (08xxx),
 * too-many-connections (53300), serialization/deadlock (40001/40P01).
 * Unknown errors do NOT retry: fail fast and let the admin press
 * retry, rather than burn transfer on a blind triple pull.
 */
const TRANSIENT_PG_CODES = new Set([
    "57P03", // cannot_connect_now: server still starting
    "53300", // too_many_connections
    "40001", // serialization_failure
    "40P01", // deadlock_detected
]);

export function isTransientDbError(error: unknown): boolean {
    const text =
        error instanceof Error
            ? `${error.name} ${error.message} ${(error as { code?: string }).code ?? ""}`
            : "";
    // Permanent by message, whatever code rides along: quota and auth
    // failures repeat identically until a human fixes the cause.
    if (
        /quota|data transfer|exceeded[^.]*limit|payment required|password authentication|authentication failed/i.test(
            text,
        )
    ) {
        return false;
    }
    const code = pgErrorCode(error);
    if (code) {
        // 08xxx is the connection-exception class; every other coded
        // error (28P01 auth, 42P01 missing table, 3D000 no database,
        // 42501 privilege, constraint violations...) is permanent
        // until something changes outside this request.
        return TRANSIENT_PG_CODES.has(code) || code.startsWith("08");
    }
    return /timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|fetch failed|network|socket hang up|temporarily unavailable/i.test(
        text,
    );
}

/** Retry transient Neon failures (sleeping compute, reset connection). */
async function writeWithRetry(port: AdminDbPort, ops: AdminWriteOp[]): Promise<void> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            await port.writeBatch(ops);
            return;
        } catch (error) {
            lastError = error;
            if (!isTransientDbError(error) || attempt === 2) throw error;
            await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
        }
    }
    throw lastError;
}

async function loadDataset(port: AdminDbPort): Promise<AdminDataset> {
    const [ageGroups, ...collections] = await Promise.all([
        port.listAgeGroups(),
        ...ADMIN_COLLECTIONS.map((collection) => port.listRows(collection)),
    ]);
    const ageGroupsByCode = new Map(ageGroups.map((g) => [g.code, g.label]));
    const dataset = {} as AdminDataset;
    ADMIN_COLLECTIONS.forEach((collection, index) => {
        (dataset as Record<AdminCollection, AdminEntity[]>)[collection] = collections[index].map(
            (row) => rowToEntity(collection, row, ageGroupsByCode),
        );
    });
    return dataset;
}

const AUDIT_ACTIONS = new Set(["create", "update", "delete", "reset"]);

export async function loadAdminFromDb(
    port: AdminDbPort,
): Promise<{ dataset: AdminDataset; activity: ActivityEntry[] }> {
    const [dataset, auditRows] = await Promise.all([
        loadDataset(port),
        // Audit history is decoration: its failure must never take the
        // whole dashboard down with it.
        port.listAudit(50).catch(() => []),
    ]);
    const activity = auditRows
        .filter((row) => AUDIT_ACTIONS.has(row.action as string))
        .map((row): ActivityEntry => ({
            id: row.id as string,
            at: toIso(row.at),
            action: row.action as ActivityEntry["action"],
            collection: (row.collection as AdminCollection | null) ?? null,
            entityId: (row.entityId as string | null) ?? null,
            label: (row.label as string) ?? "",
            actor: (row.actorLabel as string | null) ?? null,
        }));
    return { dataset, activity };
}

// ---------------------------------------------------------------------------
// In-process seed cache (Neon transfer guard)
//
// One full dashboard load pulls all twelve tables (~16k rows, ~6 MB
// raw JSON at current size). On Neon's free tier the monthly transfer
// quota is what runs out first, so repeat dashboard opens within the
// TTL are served from this process cache instead of re-pulling.
//
// Trade-offs, deliberately:
// - Freshness across instances: writes through /api/admin/entities
//   patch the handling instance's copy in place
//   (applyAdminWriteToSeedCache); other instances detect the write
//   through the audit-id freshness probe (seedCacheIsFresh) and pull
//   fresh instead of serving pre-save lists/counts for the TTL.
//   Changes with no audit row (direct SQL, the seed script) are
//   still bounded by the TTL, and the dashboard's
//   "إعادة جلب البيانات" button forces a real pull (?force=1).
// - A failed load is NEVER cached and never masked by the cache: if
//   the database cannot be read, the request fails honestly (502 in
//   the route) instead of presenting an old snapshot as live. A
//   forced load that fails also evicts the previous snapshot, since
//   we just learned the database may be unreachable — serving the
//   pre-failure copy afterwards as if nothing happened would hide
//   exactly that failure. The cost is one extra full pull on the
//   next open; honesty wins over transfer here.
// - Concurrent loads share one in-flight pull (dedupe): two tabs, a
//   double mount, or a retry storm cost one dataset transfer, not N.
//   A load that started before a write invalidated the cache is not
//   joined by later requests and its result is not cached (generation
//   check), so a write can never be hidden by a pull that began
//   before it landed.
// - Single-database assumption: the cache is module-global because
//   the app has exactly one DATABASE_URL. Per-process on serverless:
//   each warm instance caches independently, which only reduces the
//   saving, never correctness (TTL + invalidation still bound it).
// ---------------------------------------------------------------------------

// 10 minutes: with patch-on-write below, this TTL only bounds how
// stale the cache can be about changes made OUTSIDE this process
// (another instance, direct SQL, the seed script); the dashboard's
// force-refresh button (?force=1) always pulls for real.
export const ADMIN_SEED_CACHE_TTL_MS = 10 * 60 * 1000;

type AdminSeedData = Awaited<ReturnType<typeof loadAdminFromDb>>;

let seedCache: {
    value: AdminSeedData;
    expiresAt: number;
    /** Audit id the cached copy is current through; undefined = unknown
     * (patched without one), null = no audit rows existed at load. */
    lastAuditId: string | null | undefined;
} | null = null;
let seedInFlight: { generation: number; promise: Promise<AdminSeedData> } | null = null;
let seedGeneration = 0;

/** Drop the cached seed (tests, and after a failed forced pull). */
export function invalidateAdminSeedCache(): void {
    seedGeneration += 1;
    seedCache = null;
    liteCache = null;
}

/** Display order of one collection, mirroring listRows' ORDER BY. */
function sortSeedCollection(collection: AdminCollection, items: AdminEntity[]): AdminEntity[] {
    const byId = (a: AdminEntity, b: AdminEntity) => a.id.localeCompare(b.id);
    switch (collection) {
        case "matches":
            return items.sort(
                (a, b) =>
                    Date.parse((a as Match).startsAt) - Date.parse((b as Match).startsAt) ||
                    byId(a, b),
            );
        case "news":
            return items.sort(
                (a, b) =>
                    Date.parse((b as NewsArticle).publishedAt) -
                        Date.parse((a as NewsArticle).publishedAt) || byId(a, b),
            );
        case "stages":
        case "groups":
            return items.sort((a, b) => (a as Stage).order - (b as Stage).order || byId(a, b));
        default:
            // createdAt order: updates keep their slot, creates append
            // (the caller preserves/appends before calling this).
            return items;
    }
}

/**
 * Patch the cached seed after a successful dashboard write instead of
 * invalidating it. The old behaviour — invalidate on every save —
 * meant the next dashboard open/reload re-pulled all twelve tables
 * (~6 MB of Neon transfer) after EVERY edit; a 50-save editing day
 * with reloads between saves could burn hundreds of MB for data this
 * process already knows. The write response carries the exact entity
 * the database stored, so applying it to the cached copy is exact,
 * not an approximation. The generation bump stops a pull that started
 * before the write from overwriting the patched copy with pre-write
 * rows. No cache (cold process) is a no-op: the next open pulls once.
 * The activity feed gets the same entry the audit row recorded.
 */
export function applyAdminWriteToSeedCache(write: {
    collection: AdminCollection;
    action: "create" | "update" | "delete";
    /** The stored entity; null for a delete. */
    entity: AdminEntity | null;
    entityId: string;
    label: string;
    actor: string;
    at?: Date;
    /** The audit row id the write recorded, so the freshness probe
     * below can tell this patched copy is current. */
    auditId?: string;
}): void {
    seedGeneration += 1;
    // The lite seed holds counts; a write changes them, and re-pulling
    // the lite reference set (~0.9 MB) is cheap next to the full seed.
    liteCache = null;
    if (!seedCache) return;
    const { dataset, activity } = seedCache.value;
    const items = [...(dataset[write.collection] as AdminEntity[])];
    const index = items.findIndex((item) => item.id === write.entityId);
    if (write.entity === null) {
        if (index >= 0) items.splice(index, 1);
    } else if (index >= 0) {
        items[index] = write.entity;
    } else {
        items.push(write.entity);
    }
    const entry: ActivityEntry = {
        id: write.auditId ?? randomUUID(),
        at: (write.at ?? new Date()).toISOString(),
        action: write.action,
        collection: write.collection,
        entityId: write.entityId,
        label: sanitizeLabel(write.label, write.entityId),
        actor: write.actor.slice(0, 80),
    };
    seedCache = {
        expiresAt: seedCache.expiresAt,
        lastAuditId: write.auditId ?? undefined,
        value: {
            dataset: {
                ...dataset,
                [write.collection]: sortSeedCollection(write.collection, items),
            },
            activity: [entry, ...activity].slice(0, 50),
        },
    };
}

/**
 * Cross-instance freshness probe (2027-01-01 QA): the seed caches are
 * per-process, so a save handled by instance A patched only A's copy
 * while instance B kept serving pre-save lists and counts for up to
 * the 10-minute TTL — the dashboard showed totals lagging additions
 * and lists missing new rows after reload. Every dashboard write
 * records an audit row, so one tiny query (latest audit id) tells
 * whether this cached copy is still current; a mismatch pulls fresh.
 * Cost is one indexed row per dashboard open, not a dataset transfer.
 * A probe failure is treated as stale: the pull that follows either
 * succeeds honestly or surfaces the failure, never masks it.
 */
async function seedCacheIsFresh(
    port: AdminDbPort,
    lastAuditId: string | null | undefined,
): Promise<boolean> {
    if (lastAuditId === undefined) return true;
    try {
        const rows = await port.listAudit(1);
        const latest = typeof rows[0]?.id === "string" ? rows[0].id : null;
        return latest === lastAuditId;
    } catch {
        return false;
    }
}

export interface LoadAdminCachedOptions {
    /** Bypass the cache and pull from the database for real. */
    force?: boolean;
    /** Injectable clock/sleep/TTL for tests. */
    now?: number;
    ttlMs?: number;
    sleep?: (ms: number) => Promise<void>;
}

export async function loadAdminFromDbCached(
    port: AdminDbPort,
    options: LoadAdminCachedOptions = {},
): Promise<AdminSeedData> {
    const now = options.now ?? Date.now();
    if (
        !options.force &&
        seedCache &&
        seedCache.expiresAt > now &&
        (await seedCacheIsFresh(port, seedCache.lastAuditId))
    ) {
        return seedCache.value;
    }
    // Join an in-flight pull from the current generation: it is a real
    // database read that started moments ago, so even a forced request
    // is honestly served by it. A pull from before the last write
    // (older generation) must not be joined — it may predate the write.
    if (seedInFlight && seedInFlight.generation === seedGeneration) {
        return seedInFlight.promise;
    }

    const generation = seedGeneration;
    const sleep =
        options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    const promise = (async (): Promise<AdminSeedData> => {
        let lastError: unknown;
        for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
                const value = await loadAdminFromDb(port);
                // Cache only if no write invalidated us mid-pull.
                if (generation === seedGeneration) {
                    seedCache = {
                        value,
                        lastAuditId: value.activity[0]?.id ?? null,
                        expiresAt:
                            (options.now ?? Date.now()) +
                            (options.ttlMs ?? ADMIN_SEED_CACHE_TTL_MS),
                    };
                }
                return value;
            } catch (error) {
                lastError = error;
                // Permanent failures (quota/auth/missing tables) fail
                // identically on retry and each attempt re-pulls the
                // dataset: fail fast. Transient ones (sleeping Neon
                // compute) get the same 3 attempts as before.
                if (!isTransientDbError(error) || attempt === 2) break;
                await sleep(1000 * (attempt + 1));
            }
        }
        if (options.force) seedCache = null;
        throw lastError;
    })();

    seedInFlight = { generation, promise };
    try {
        return await promise;
    } finally {
        // Only clear our own slot: a newer pull may have replaced it.
        if (seedInFlight?.promise === promise) seedInFlight = null;
    }
}

// ---------------------------------------------------------------------------
// Lite seed + server-paginated lists (Stage 4, growth ×10)
//
// The cold dashboard open used to pull all eleven tables (~5.5 MB of
// Neon transfer; matches alone 3.8 MB). The lite seed pulls only the
// reference collections the chrome/forms need (governorates,
// competitions, seasons, stages, groups, clubs, teams, venues, news
// categories ≈ 0.9 MB) plus COUNT(*)s; matches / participations / news
// arrive page by page through listAdminPage. The full seed remains
// available (?full=1) for the screens that genuinely need everything
// (tools, test cleanup, participations tab) — on demand, not on open.
// ---------------------------------------------------------------------------

export const ADMIN_HEAVY_COLLECTIONS: readonly AdminCollection[] = [
    "matches",
    "participations",
    "news",
];

export type AdminLiteData = {
    dataset: AdminDataset;
    activity: ActivityEntry[];
    counts: Record<AdminCollection, number>;
    matchStatusCounts: Record<string, number>;
    newsCategoryCounts: Record<string, number>;
    matchesByMonth: DashboardCounts["matchesByMonth"];
};

let liteCache: {
    value: AdminLiteData;
    expiresAt: number;
    lastAuditId: string | null | undefined;
} | null = null;
let liteInFlight: { generation: number; promise: Promise<AdminLiteData> } | null = null;

async function loadAdminLiteFromDb(port: AdminDbPort): Promise<AdminLiteData> {
    const reference = ADMIN_COLLECTIONS.filter(
        (collection) => !ADMIN_HEAVY_COLLECTIONS.includes(collection),
    );
    const [ageGroups, auditRows, dashboardCounts, ...collections] = await Promise.all([
        port.listAgeGroups(),
        port.listAudit(50).catch(() => []),
        port.dashboardCounts
            ? port.dashboardCounts()
            : Promise.resolve<DashboardCounts | null>(null),
        ...reference.map((collection) => port.listRows(collection)),
    ]);
    const ageGroupsByCode = new Map(ageGroups.map((g) => [g.code, g.label]));
    const dataset = {} as AdminDataset;
    for (const collection of ADMIN_COLLECTIONS) {
        (dataset as Record<AdminCollection, AdminEntity[]>)[collection] = [];
    }
    reference.forEach((collection, index) => {
        (dataset as Record<AdminCollection, AdminEntity[]>)[collection] = collections[index].map(
            (row) => rowToEntity(collection, row, ageGroupsByCode),
        );
    });
    const counts = {} as Record<AdminCollection, number>;
    for (const collection of ADMIN_COLLECTIONS) {
        counts[collection] = dashboardCounts?.counts[collection] ?? dataset[collection].length;
    }
    return {
        dataset,
        activity: auditRows
            .filter((row) => AUDIT_ACTIONS.has(row.action as string))
            .map((row): ActivityEntry => ({
                id: row.id as string,
                at: toIso(row.at),
                action: row.action as ActivityEntry["action"],
                collection: (row.collection as AdminCollection | null) ?? null,
                entityId: (row.entityId as string | null) ?? null,
                label: (row.label as string) ?? "",
                actor: (row.actorLabel as string | null) ?? null,
            })),
        counts,
        matchStatusCounts: dashboardCounts?.matchStatusCounts ?? {},
        newsCategoryCounts: dashboardCounts?.newsCategoryCounts ?? {},
        matchesByMonth: dashboardCounts?.matchesByMonth ?? [],
    };
}

export async function loadAdminLiteFromDbCached(
    port: AdminDbPort,
    options: LoadAdminCachedOptions = {},
): Promise<AdminLiteData> {
    const now = options.now ?? Date.now();
    if (
        !options.force &&
        liteCache &&
        liteCache.expiresAt > now &&
        (await seedCacheIsFresh(port, liteCache.lastAuditId))
    ) {
        return liteCache.value;
    }
    if (liteInFlight && liteInFlight.generation === seedGeneration) {
        return liteInFlight.promise;
    }
    const generation = seedGeneration;
    const sleep =
        options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    const promise = (async (): Promise<AdminLiteData> => {
        let lastError: unknown;
        for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
                const value = await loadAdminLiteFromDb(port);
                if (generation === seedGeneration) {
                    liteCache = {
                        value,
                        lastAuditId: value.activity[0]?.id ?? null,
                        expiresAt:
                            (options.now ?? Date.now()) +
                            (options.ttlMs ?? ADMIN_SEED_CACHE_TTL_MS),
                    };
                }
                return value;
            } catch (error) {
                lastError = error;
                if (!isTransientDbError(error) || attempt === 2) break;
                await sleep(1000 * (attempt + 1));
            }
        }
        if (options.force) liteCache = null;
        throw lastError;
    })();
    liteInFlight = { generation, promise };
    try {
        return await promise;
    } finally {
        if (liteInFlight?.promise === promise) liteInFlight = null;
    }
}

/** Search haystack per entity for the in-memory list fallback. */
function listSearchText(collection: AdminCollection, entity: AdminEntity): string {
    const record = entity as Record<string, unknown>;
    const fields =
        collection === "news"
            ? ["title", "excerpt", "slug"]
            : collection === "matches"
              ? ["id", "venueName", "status", "statusNote"]
              : collection === "participations"
                ? ["id", "groupId", "teamId"]
                : collection === "venues"
                  ? ["name", "slug", "area", "address"]
                  : ["name", "nameEn", "slug", "city", "squadLabel"];
    return fields.map((field) => String(record[field] ?? "")).join(" ");
}

/**
 * One page of a heavy dashboard list. With a real adapter the search /
 * filter / sort / pagination run in Postgres; the fallback (test
 * fakes) applies the identical contract in memory over listRows.
 */
export async function listAdminPage(
    port: AdminDbPort,
    query: AdminListQuery,
): Promise<{ items: AdminEntity[]; total: number; page: number; pageSize: number }> {
    const ageGroups = await port.listAgeGroups().catch(() => []);
    const ageGroupsByCode = new Map(ageGroups.map((g) => [g.code, g.label]));
    if (port.listRowsPage) {
        const { rows, total } = await port.listRowsPage(query);
        return {
            items: rows.map((row) => rowToEntity(query.collection, row, ageGroupsByCode)),
            total,
            page: query.page,
            pageSize: query.pageSize,
        };
    }
    const rows = await port.listRows(query.collection);
    const entities = rows.map((row) => rowToEntity(query.collection, row, ageGroupsByCode));
    const { items, total } = applyAdminListQuery(
        entities as unknown as Record<string, unknown>[],
        query,
        (item) => listSearchText(query.collection, item as unknown as AdminEntity),
    );
    return {
        items: items as unknown as AdminEntity[],
        total,
        page: query.page,
        pageSize: query.pageSize,
    };
}

export { normalizeListSearch };

/** Parent references of one entity, for the live-parent check. */
export function parentReferences(
    collection: AdminCollection,
    entity: AdminEntity,
): ParentReference[] {
    const refs: ParentReference[] = [];
    const add = (table: ReferenceTable, id: string | null | undefined, label: string) => {
        if (id) refs.push({ table, id, label });
    };
    switch (collection) {
        case "competitions":
            add("governorates", (entity as Competition).governorateId, "المحافظة");
            break;
        case "seasons":
            add("competitions", (entity as Season).competitionId, "البطولة");
            break;
        case "stages": {
            const e = entity as Stage;
            add("seasons", e.seasonId, "الموسم");
            add("stages", e.linkedStageId, "المرحلة المرتبطة");
            break;
        }
        case "groups":
            add("stages", (entity as Group).stageId, "المرحلة");
            break;
        case "participations": {
            const e = entity as TeamParticipation;
            add("groups", e.groupId, "المجموعة");
            add("teams", e.teamId, "الفريق");
            break;
        }
        case "clubs":
            add("governorates", (entity as Club).governorateId, "المحافظة");
            break;
        case "teams":
            add("clubs", (entity as Team).clubId, "النادي");
            break;
        case "venues":
            add("governorates", (entity as Venue).governorateId, "المحافظة");
            break;
        case "matches": {
            const e = entity as Match;
            add("groups", e.groupId, "المجموعة");
            add("teams", e.homeTeamId, "الفريق المضيف");
            add("teams", e.awayTeamId, "الفريق الضيف");
            add("venues", e.venueId, "الملعب");
            add("teams", e.forfeitedByTeamId, "الفريق المنسحب");
            break;
        }
        case "news": {
            const e = entity as NewsArticle;
            add("newsCategories", e.categoryId, "تصنيف الخبر");
            add("competitions", e.competitionId, "البطولة");
            add("clubs", e.clubId, "النادي");
            add("teams", e.teamId, "الفريق");
            break;
        }
        case "governorates":
        case "newsCategories":
            break;
    }
    return refs;
}

export interface WriteOptions {
    /**
     * The version the caller read (null = caller believes this is a
     * create). With enforceVersion (the HTTP route), a mismatch with
     * the stored row is a 409: a stale tab never overwrites a newer
     * save and never resurrects a soft-deleted row.
     */
    expectedVersion?: number | null;
    enforceVersion?: boolean;
    /** admin_users.id of the acting account, for the audit log. */
    actorId?: string | null;
    /**
     * How the team form's club picker was resolved. Required on the
     * HTTP path for teams: clubId alone cannot distinguish an explicit
     * «بدون نادٍ» choice from a typed-but-unpicked club name, and the
     * latter saved silently unlinked live (2027-01-01 round 3) even
     * with the UI pending guard — automation/DOM fills can bypass the
     * picker's React state entirely.
     */
    clubSelection?: ClubSelectionGuard;
}

export type ClubSelectionState = "selected" | "explicit-none" | "pending" | "undecided";

export interface ClubSelectionGuard {
    state: ClubSelectionState;
    /** Text left in the picker input at submit time, if any. */
    typedText?: string;
}

/**
 * Server-side team→club guard. Returns an Arabic refusal message, or
 * null when the save may proceed. A team may be club-less ONLY by the
 * explicit «بدون نادٍ» pick; typed text, an unresolved picker, or a
 * missing guard (stale/foreign client) all refuse.
 */
export function teamClubSelectionError(
    clubId: string | null,
    guard: ClubSelectionGuard | undefined,
): string | null {
    const typed = guard?.typedText?.trim() ?? "";
    if (!guard) {
        return "اختر النادي من الاقتراحات أو اختر «بدون نادٍ» صراحة قبل الحفظ.";
    }
    if (guard.state === "pending" || guard.state === "undecided") {
        return "اختر النادي من الاقتراحات أو اختر «بدون نادٍ» صراحة قبل الحفظ.";
    }
    if (typed && guard.state !== "selected") {
        return `اسم النادي المكتوب «${typed}» لم يُختر من الاقتراحات، فلم يُحفظ الفريق. اختره من القائمة أو امسح الاسم واختر «بدون نادٍ».`;
    }
    if (clubId === null && guard.state !== "explicit-none") {
        return "الفريق بلا نادٍ لا يُحفظ إلا باختيار «بدون نادٍ» صراحة من القائمة.";
    }
    if (clubId !== null && guard.state !== "selected") {
        return "اختر النادي من الاقتراحات قبل الحفظ.";
    }
    return null;
}

const STALE_WRITE_MESSAGE =
    "العنصر ده اتعدّل أو اتحذف من تبويب أو جهاز تاني بعد ما فتحته، فالحفظ اترفض عشان ما يضيعش التعديل الأحدث. حدّث الصفحة وراجع البيانات الحالية ثم حاول تاني.";

function rowVersion(row: Row | null): number {
    return row && typeof row.version === "number" ? row.version : 1;
}

export async function upsertAdminEntity(
    port: AdminDbPort,
    collection: AdminCollection,
    rawEntity: unknown,
    rawLabel: unknown,
    now: Date = new Date(),
    actor = "shared-admin",
    options: WriteOptions = {},
): Promise<{ action: "create" | "update"; entity: AdminEntity; auditId: string }> {
    const parsed = parseAdminEntity(collection, rawEntity);
    if (!parsed.ok) throw new AdminDbError(400, parsed.error);
    let entity = parsed.entity;

    // Team→club: on the HTTP path the picker resolution is mandatory
    // (see ClubSelectionGuard). Direct in-process callers (tests, seed
    // tooling) that pass a guard get the same check; without one they
    // keep the old behaviour, since they never had a picker.
    if (collection === "teams" && (options.enforceVersion || options.clubSelection)) {
        const message = teamClubSelectionError(
            (entity as Team).clubId,
            options.clubSelection,
        );
        if (message) {
            throw new AdminDbError(422, message, {
                code: "club_selection_unresolved",
                field: "clubId",
            });
        }
    }

    let existing = await port.findRow(collection, entity.id);
    let resurrectingParticipation = false;
    if (!existing && collection === "participations") {
        // The (group, team) pair is unique: re-adding a previously
        // removed participation resurrects its row instead of colliding
        // with the unique index under a fresh id. This is a deliberate
        // re-add from the current screen (fresh id), unlike a stale tab
        // saving the deleted row's own id, which is refused below.
        const participation = entity as TeamParticipation;
        const byPair = await port.findParticipation(participation.groupId, participation.teamId);
        if (byPair) {
            existing = byPair;
            resurrectingParticipation = Boolean(byPair.deletedAt);
            entity = { ...participation, id: byPair.id as string };
        }
    }

    if (existing?.deletedAt && !resurrectingParticipation) {
        throw new AdminDbError(
            409,
            "العنصر ده محذوف أصلًا من قاعدة البيانات، فالحفظ اترفض ومش هيتحيى بصمت. حدّث الصفحة؛ ولو الحذف كان بالغلط، الاسترجاع بيتم بقرار صريح من الإدارة مش من تبويب قديم.",
        );
    }
    const action: "create" | "update" = existing && !existing.deletedAt ? "update" : "create";
    if (options.enforceVersion) {
        const expected = options.expectedVersion ?? null;
        if (action === "update" && expected !== rowVersion(existing)) {
            throw new AdminDbError(409, STALE_WRITE_MESSAGE);
        }
        if (action === "create" && !resurrectingParticipation && expected !== null) {
            throw new AdminDbError(409, STALE_WRITE_MESSAGE);
        }
    }

    // Parents must exist and be live: writing under a soft-deleted
    // club/season/group would orphan the row on the public site.
    const refs = parentReferences(collection, entity);
    if (refs.length > 0) {
        const states = await port.checkReferences(refs);
        for (let i = 0; i < refs.length; i += 1) {
            if (states[i] === "deleted") {
                throw new AdminDbError(
                    422,
                    `«${refs[i].label}» المرتبط محذوف من قاعدة البيانات، فمش ممكن الحفظ تحته. اختر عنصرًا موجودًا أو حدّث الصفحة.`,
                );
            }
            if (states[i] === "missing") {
                throw new AdminDbError(
                    422,
                    `«${refs[i].label}» المرتبط غير موجود في قاعدة البيانات، فمش ممكن الحفظ. حدّث الصفحة واختر من القائمة الحالية.`,
                );
            }
        }
    }

    // A match's teams must participate in its group (Phase 2) — but
    // only enforced on create, or when the group/teams actually change:
    // historical matches whose teams never had a participation row must
    // stay editable (score/status fixes) instead of becoming unsavable.
    if (collection === "matches") {
        const match = entity as Match;
        const pairingChanged =
            action === "create" ||
            !existing ||
            existing.groupId !== match.groupId ||
            existing.homeTeamId !== match.homeTeamId ||
            existing.awayTeamId !== match.awayTeamId;
        if (pairingChanged) {
            const sides = [
                { teamId: match.homeTeamId, label: "الفريق المضيف", field: "homeTeamId" },
                { teamId: match.awayTeamId, label: "الفريق الضيف", field: "awayTeamId" },
            ] as const;
            for (const side of sides) {
                const participation = await port.findParticipation(
                    match.groupId,
                    side.teamId,
                );
                if (!participation || participation.deletedAt) {
                    throw new AdminDbError(
                        422,
                        `«${side.label}» مش مشارك في المجموعة دي، فمش ممكن حفظ المباراة. أضف مشاركته في المجموعة الأول من شاشة البطولات، أو اختر فريقًا مشاركًا.`,
                        { code: "team_not_in_group", field: side.field },
                    );
                }
            }
        }
    }

    const nextVersion = existing ? rowVersion(existing) + 1 : 1;
    const row = { ...entityToRow(collection, entity, now), version: nextVersion };
    const ops: AdminWriteOp[] = [];
    if (collection === "competitions") {
        const ageGroup = (entity as Competition).ageGroup;
        if (ageGroup) {
            ops.push({
                kind: "upsertAgeGroup",
                code: ageGroup.code,
                label: ageGroup.label,
            });
        }
    }
    ops.push({
        kind: "upsert",
        collection,
        row,
        expectedVersion: options.enforceVersion
            ? action === "update" || resurrectingParticipation
                ? rowVersion(existing)
                : null
            : undefined,
    });
    const auditId = randomUUID();
    ops.push({
        kind: "audit",
        entry: {
            id: auditId,
            action,
            collection,
            entityId: entity.id,
            label: sanitizeLabel(rawLabel, entity.id),
            actorLabel: actor.slice(0, 80),
            actorId: options.actorId ?? null,
        },
    });

    try {
        await writeWithRetry(port, ops);
    } catch (error) {
        const slug =
            "slug" in entity && typeof entity.slug === "string"
                ? entity.slug
                : undefined;
        throw mapWriteError(error, { slug });
    }

    if (options.enforceVersion) {
        // The conditional write is the real lock; this re-read detects
        // the loser of a same-instant race (its update matched no row
        // because the winner already bumped the version).
        const after = await port.findRow(collection, entity.id);
        const afterUpdated =
            after?.updatedAt instanceof Date
                ? after.updatedAt.getTime()
                : typeof after?.updatedAt === "string"
                  ? Date.parse(after.updatedAt)
                  : null;
        if (
            !after ||
            after.deletedAt ||
            rowVersion(after) !== nextVersion ||
            (action === "create" && afterUpdated !== null && afterUpdated !== now.getTime())
        ) {
            throw new AdminDbError(409, STALE_WRITE_MESSAGE);
        }
    }

    const ageGroupsByCode = new Map<string, string>();
    if (collection === "competitions") {
        const ageGroup = (entity as Competition).ageGroup;
        if (ageGroup) ageGroupsByCode.set(ageGroup.code, ageGroup.label);
    }
    return { action, entity: rowToEntity(collection, row, ageGroupsByCode), auditId };
}

/**
 * The delete guard over reference COUNTS instead of a full dataset.
 * Messages, counts and check order mirror deleteGuard in
 * repository.ts exactly (the UI guard); the equivalence is locked by
 * tests comparing both verdicts, so edit the two together.
 */
export function deleteGuardFromCounts(
    collection: AdminCollection,
    counts: DeleteReferenceCounts,
): { ok: boolean; reason?: string } {
    const blocked = (reason: string) => ({ ok: false, reason });
    if (counts.media > 0)
        return blocked(`لا يمكن الحذف: مرتبط بـ ${counts.media} ملف في سجل الوسائط.`);
    switch (collection) {
        case "governorates":
            if (counts.competitions > 0)
                return blocked(`لا يمكن حذف المحافظة: مرتبطة بـ ${counts.competitions} بطولة.`);
            if (counts.clubs > 0)
                return blocked(`لا يمكن حذف المحافظة: مرتبطة بـ ${counts.clubs} نادٍ.`);
            if (counts.venues > 0)
                return blocked(`لا يمكن حذف المحافظة: بها ${counts.venues} ملعب.`);
            if (counts.registrations > 0)
                return blocked(`لا يمكن حذف المحافظة: مرتبطة بـ ${counts.registrations} تسجيل.`);
            return { ok: true };
        case "competitions":
            if (counts.seasons > 0)
                return blocked(
                    `لا يمكن حذف البطولة: لها ${counts.seasons} موسم. احذف المواسم أولًا.`,
                );
            if (counts.news > 0)
                return blocked(`لا يمكن حذف البطولة: مرتبطة بـ ${counts.news} خبر.`);
            return { ok: true };
        case "seasons":
            if (counts.stages > 0)
                return blocked(
                    `لا يمكن حذف الموسم: له ${counts.stages} مرحلة. احذف المراحل أولًا.`,
                );
            if (counts.roster > 0)
                return blocked(`لا يمكن حذف الموسم: به ${counts.roster} قيد لاعب في القوائم.`);
            if (counts.coaches > 0)
                return blocked(`لا يمكن حذف الموسم: به ${counts.coaches} تعيين مدرب.`);
            return { ok: true };
        case "stages":
            if (counts.groups > 0)
                return blocked(
                    `لا يمكن حذف المرحلة: لها ${counts.groups} مجموعة. احذف المجموعات أولًا.`,
                );
            if (counts.linkedStages > 0)
                return blocked(
                    "لا يمكن حذف المرحلة: مرتبطة كدوري مرتبط بمرحلة أخرى. فك الارتباط أولًا.",
                );
            return { ok: true };
        case "groups":
            if (counts.matches > 0)
                return blocked(
                    `لا يمكن حذف المجموعة: لها ${counts.matches} مباراة. احذف المباريات أولًا.`,
                );
            if (counts.participations > 0)
                return blocked(
                    `لا يمكن حذف المجموعة: بها ${counts.participations} فريق مشارك. أزل المشاركات أولًا.`,
                );
            return { ok: true };
        case "participations":
            if (counts.matches > 0)
                return blocked(
                    `لا يمكن إزالة مشاركة الفريق: له ${counts.matches} مباراة في هذه المجموعة.`,
                );
            return { ok: true };
        case "clubs":
            if (counts.teams > 0)
                return blocked(`لا يمكن حذف النادي: له ${counts.teams} فريق. احذف الفرق أولًا.`);
            if (counts.news > 0) return blocked(`لا يمكن حذف النادي: مرتبط بـ ${counts.news} خبر.`);
            return { ok: true };
        case "teams":
            if (counts.matches > 0)
                return blocked(`لا يمكن حذف الفريق: له ${counts.matches} مباراة. احذفها أولًا.`);
            if (counts.participations > 0)
                return blocked(
                    `لا يمكن حذف الفريق: مشارك في ${counts.participations} مجموعة. أزل المشاركات أولًا.`,
                );
            if (counts.news > 0) return blocked(`لا يمكن حذف الفريق: مرتبط بـ ${counts.news} خبر.`);
            if (counts.roster > 0)
                return blocked(`لا يمكن حذف الفريق: به ${counts.roster} قيد لاعب في القوائم.`);
            if (counts.coaches > 0)
                return blocked(`لا يمكن حذف الفريق: به ${counts.coaches} تعيين مدرب.`);
            if (counts.matchStats > 0)
                return blocked(`لا يمكن حذف الفريق: له ${counts.matchStats} سجل إحصائيات مباريات.`);
            return { ok: true };
        case "matches":
            if (counts.matchStats > 0)
                return blocked(
                    `لا يمكن حذف المباراة: لها ${counts.matchStats} سجل إحصائيات لاعبين.`,
                );
            if (counts.featured > 0) return blocked("لا يمكن حذف المباراة: مختارة كمباراة مميزة.");
            if (counts.polls > 0)
                return blocked("لا يمكن حذف المباراة: لها استطلاع جمهور بأصوات مسجلة.");
            return { ok: true };
        case "venues":
            if (counts.matches > 0)
                return blocked(
                    `لا يمكن حذف الملعب: مرتبط بـ ${counts.matches} مباراة. انقل المباريات لملعب آخر أو احذفها أولًا.`,
                );
            return { ok: true };
        case "newsCategories":
            if (counts.news > 0)
                return blocked(
                    `لا يمكن حذف التصنيف: به ${counts.news} خبر. انقل الأخبار لتصنيف آخر أولًا.`,
                );
            return { ok: true };
        case "news":
            return { ok: true };
    }
}

export async function deleteAdminEntity(
    port: AdminDbPort,
    collection: AdminCollection,
    id: string,
    rawLabel: unknown,
    now: Date = new Date(),
    actor = "shared-admin",
    options: WriteOptions = {},
): Promise<{ auditId: string }> {
    // Server-side referential guard over the CURRENT database state,
    // re-checked here so a stale tab or a hand-made request cannot
    // orphan records. Targeted COUNT(*) queries only: this used to
    // pull all twelve tables (~6 MB) per delete just to count
    // references, which is exactly the Neon transfer we cannot spend.
    const existing = await port.findRow(collection, id);
    if (!existing || existing.deletedAt) {
        throw new AdminDbError(404, "العنصر غير موجود أصلًا في قاعدة البيانات.");
    }
    const existingVersion = rowVersion(existing);
    if (options.enforceVersion && (options.expectedVersion ?? null) !== existingVersion) {
        throw new AdminDbError(409, STALE_WRITE_MESSAGE);
    }
    const participation =
        collection === "participations"
            ? {
                  groupId: existing.groupId as string,
                  teamId: existing.teamId as string,
              }
            : undefined;
    const counts = await port.countDeleteReferences(collection, id, participation);
    const verdict = deleteGuardFromCounts(collection, counts);
    if (!verdict.ok) {
        throw new AdminDbError(
            409,
            verdict.reason ?? "لا يمكن حذف العنصر لأنه مرتبط ببيانات أخرى.",
        );
    }
    const auditId = randomUUID();
    try {
        await writeWithRetry(port, [
            {
                kind: "softDelete",
                collection,
                id,
                at: now,
                expectedVersion: options.enforceVersion ? existingVersion : undefined,
            },
            {
                kind: "audit",
                entry: {
                    id: auditId,
                    action: "delete",
                    collection,
                    entityId: id,
                    label: sanitizeLabel(rawLabel, id),
                    actorLabel: actor.slice(0, 80),
                    actorId: options.actorId ?? null,
                },
            },
        ]);
    } catch (error) {
        throw mapWriteError(error);
    }
    if (options.enforceVersion) {
        const after = await port.findRow(collection, id);
        if (!after?.deletedAt || rowVersion(after) !== existingVersion + 1) {
            throw new AdminDbError(409, STALE_WRITE_MESSAGE);
        }
    }
    return { auditId };
}

// ---------------------------------------------------------------------------
// Drizzle adapter (the only place table objects are touched)
// ---------------------------------------------------------------------------

const TABLES: Record<AdminCollection, unknown> = {
    governorates: schema.governorates,
    competitions: schema.competitions,
    seasons: schema.seasons,
    stages: schema.stages,
    groups: schema.groups,
    participations: schema.participations,
    clubs: schema.clubs,
    teams: schema.teams,
    venues: schema.venues,
    matches: schema.matches,
    newsCategories: schema.newsCategories,
    news: schema.newsArticles,
};

/**
 * Columns the dashboard actually reads, per collection: exactly the
 * fields rowToEntity consumes (plus deletedAt for findRow's
 * resurrection check). The old select() pulled every column of every
 * row — createdAt/updatedAt/deletedAt timestamps on ~16k rows and
 * clubs.sourcePath import provenance included — inflating the ~6 MB
 * seed pull with data the UI never shows. Keep in sync with
 * entityToRow/rowToEntity above: a field added there must be added
 * here or the dashboard silently reads it as missing.
 */
const ADMIN_ROW_COLUMNS: Record<AdminCollection, readonly string[]> = {
    governorates: ["id", "slug", "name", "version"],
    competitions: [
        "id",
        "slug",
        "name",
        "nameEn",
        "gender",
        "scope",
        "ageGroupCode",
        "governorateId",
        "logoUrl",
        "description",
        "version",
    ],
    seasons: ["id", "competitionId", "label", "startDate", "endDate", "isCurrent", "version"],
    stages: [
        "id",
        "seasonId",
        "name",
        "type",
        "order",
        "scoringRules",
        "tieBreakers",
        "linkedStageId",
        "version",
    ],
    groups: ["id", "stageId", "name", "order", "zones", "isProvisional", "notes", "version"],
    participations: ["id", "groupId", "teamId", "version"],
    clubs: [
        "id",
        "slug",
        "name",
        "nameIsRecorded",
        "regionLabel",
        "declaredTeamCount",
        "nameEn",
        "governorateId",
        "city",
        "description",
        "logoUrl",
        "version",
    ],
    teams: [
        "id",
        "slug",
        "name",
        "nameEn",
        "shortName",
        "clubId",
        "country",
        "squadLabel",
        "logoUrl",
        "version",
    ],
    venues: [
        "id",
        "slug",
        "name",
        "address",
        "area",
        "governorateId",
        "latitude",
        "longitude",
        "mapUrl",
        "imageUrl",
        "description",
        "capacity",
        "courtType",
        "surface",
        "facilities",
        "openingHours",
        "version",
    ],
    matches: [
        "id",
        "groupId",
        "round",
        "homeTeamId",
        "awayTeamId",
        "venueId",
        "venueName",
        "startsAt",
        "startsAtIsDateOnly",
        "status",
        "statusNote",
        "homeScore",
        "awayScore",
        "quarterScores",
        "period",
        "postponedTo",
        "forfeitedByTeamId",
        "sourceName",
        "sourceUrl",
        // Match.updatedAt is part of the domain entity (shown in admin).
        "updatedAt",
        "version",
    ],
    newsCategories: ["id", "slug", "name", "version"],
    news: [
        "id",
        "slug",
        "title",
        "excerpt",
        "body",
        "categoryId",
        "competitionId",
        "clubId",
        "teamId",
        "imageUrl",
        "publishedAt",
        "sourceName",
        "sourceUrl",
        "version",
    ],
};

export function createDrizzleAdminPort(db: Db): AdminDbPort {
    // The twelve tables share id/createdAt/updatedAt/deletedAt but differ
    // otherwise; the port boundary is Row-shaped on purpose, so the
    // adapter casts once here instead of threading twelve generics.
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const table = (collection: AdminCollection): any => TABLES[collection];
    const columns = (collection: AdminCollection, extra: readonly string[] = []): any =>
        Object.fromEntries(
            [...ADMIN_ROW_COLUMNS[collection], ...extra].map((name) => [
                name,
                table(collection)[name],
            ]),
        );

    return {
        async listRows(collection) {
            const t = table(collection);
            const ordering =
                collection === "stages" || collection === "groups"
                    ? [asc(t.order), asc(t.createdAt), asc(t.id)]
                    : collection === "matches"
                      ? [asc(t.startsAt), asc(t.id)]
                      : collection === "news"
                        ? [desc(t.publishedAt), asc(t.id)]
                        : [asc(t.createdAt), asc(t.id)];
            return db
                .select(columns(collection))
                .from(t)
                .where(isNull(t.deletedAt))
                .orderBy(...ordering);
        },
        async findRow(collection, id) {
            const t = table(collection);
            const rows = await db
                .select(columns(collection, ["deletedAt", "updatedAt"]))
                .from(t)
                .where(eq(t.id, id))
                .limit(1);
            return rows[0] ?? null;
        },
        async findParticipation(groupId, teamId) {
            const rows = await db
                .select(columns("participations", ["deletedAt", "updatedAt"]))
                .from(schema.participations)
                .where(
                    and(
                        eq(schema.participations.groupId, groupId),
                        eq(schema.participations.teamId, teamId),
                    ),
                )
                .limit(1);
            return rows[0] ?? null;
        },
        async checkReferences(refs) {
            return Promise.all(
                refs.map(async (ref): Promise<ReferenceState> => {
                    const t = table(ref.table);
                    const rows = await db
                        .select({ deletedAt: t.deletedAt })
                        .from(t)
                        .where(eq(t.id, ref.id))
                        .limit(1);
                    if (rows.length === 0) return "missing";
                    return rows[0].deletedAt ? "deleted" : "live";
                }),
            );
        },
        async countDeleteReferences(collection, id, participation) {
            // COUNT(*) over live rows only, mirroring what the old
            // full-dataset guard saw (listRows filters soft-deleted).
            const counts: DeleteReferenceCounts = {
                competitions: 0,
                clubs: 0,
                seasons: 0,
                stages: 0,
                linkedStages: 0,
                groups: 0,
                participations: 0,
                teams: 0,
                matches: 0,
                news: 0,
                venues: 0,
                roster: 0,
                coaches: 0,
                matchStats: 0,
                featured: 0,
                polls: 0,
                registrations: 0,
                media: 0,
            };
            const countWhere = async (t: any, condition: any): Promise<number> => {
                const rows = await db
                    .select({ value: count() })
                    .from(t)
                    .where(and(isNull(t.deletedAt), condition));
                return Number(rows[0]?.value ?? 0);
            };
            const {
                competitions,
                clubs,
                seasons,
                stages,
                groups,
                participations,
                teams,
                matches,
                newsArticles,
                venues,
                rosterEntries,
                coachAssignments,
                matchPlayerStats,
                featuredMatches,
                fanPolls,
                opportunityPosts,
                generalRegistrations,
                mediaAssets,
            } = schema;
            // Media registry references entities by loose id; it can
            // block any collection's delete.
            counts.media = await countWhere(mediaAssets, eq(mediaAssets.entityId, id));
            switch (collection) {
                case "governorates": {
                    const [
                        competitionCount,
                        clubCount,
                        venueCount,
                        opportunityCount,
                        generalCount,
                    ] = await Promise.all([
                        countWhere(competitions, eq(competitions.governorateId, id)),
                        countWhere(clubs, eq(clubs.governorateId, id)),
                        countWhere(venues, eq(venues.governorateId, id)),
                        countWhere(opportunityPosts, eq(opportunityPosts.governorateId, id)),
                        countWhere(
                            generalRegistrations,
                            eq(generalRegistrations.governorateId, id),
                        ),
                    ]);
                    counts.competitions = competitionCount;
                    counts.clubs = clubCount;
                    counts.venues = venueCount;
                    counts.registrations = opportunityCount + generalCount;
                    break;
                }
                case "competitions":
                    [counts.seasons, counts.news] = await Promise.all([
                        countWhere(seasons, eq(seasons.competitionId, id)),
                        countWhere(newsArticles, eq(newsArticles.competitionId, id)),
                    ]);
                    break;
                case "seasons":
                    [counts.stages, counts.roster, counts.coaches] = await Promise.all([
                        countWhere(stages, eq(stages.seasonId, id)),
                        countWhere(rosterEntries, eq(rosterEntries.seasonId, id)),
                        countWhere(coachAssignments, eq(coachAssignments.seasonId, id)),
                    ]);
                    break;
                case "stages":
                    [counts.groups, counts.linkedStages] = await Promise.all([
                        countWhere(groups, eq(groups.stageId, id)),
                        countWhere(stages, eq(stages.linkedStageId, id)),
                    ]);
                    break;
                case "groups":
                    [counts.matches, counts.participations] = await Promise.all([
                        countWhere(matches, eq(matches.groupId, id)),
                        countWhere(participations, eq(participations.groupId, id)),
                    ]);
                    break;
                case "participations":
                    if (participation) {
                        counts.matches = await countWhere(
                            matches,
                            and(
                                eq(matches.groupId, participation.groupId),
                                or(
                                    eq(matches.homeTeamId, participation.teamId),
                                    eq(matches.awayTeamId, participation.teamId),
                                ),
                            ),
                        );
                    }
                    break;
                case "clubs":
                    [counts.teams, counts.news] = await Promise.all([
                        countWhere(teams, eq(teams.clubId, id)),
                        countWhere(newsArticles, eq(newsArticles.clubId, id)),
                    ]);
                    break;
                case "teams":
                    [
                        counts.matches,
                        counts.participations,
                        counts.news,
                        counts.roster,
                        counts.coaches,
                        counts.matchStats,
                    ] = await Promise.all([
                        countWhere(
                            matches,
                            or(
                                eq(matches.homeTeamId, id),
                                eq(matches.awayTeamId, id),
                                eq(matches.forfeitedByTeamId, id),
                            ),
                        ),
                        countWhere(participations, eq(participations.teamId, id)),
                        countWhere(newsArticles, eq(newsArticles.teamId, id)),
                        countWhere(rosterEntries, eq(rosterEntries.teamId, id)),
                        countWhere(coachAssignments, eq(coachAssignments.teamId, id)),
                        countWhere(matchPlayerStats, eq(matchPlayerStats.teamId, id)),
                    ]);
                    break;
                case "venues":
                    counts.matches = await countWhere(matches, eq(matches.venueId, id));
                    break;
                case "newsCategories":
                    counts.news = await countWhere(newsArticles, eq(newsArticles.categoryId, id));
                    break;
                case "matches":
                    [counts.matchStats, counts.featured, counts.polls] = await Promise.all([
                        countWhere(matchPlayerStats, eq(matchPlayerStats.matchId, id)),
                        countWhere(featuredMatches, eq(featuredMatches.matchId, id)),
                        countWhere(fanPolls, eq(fanPolls.matchId, id)),
                    ]);
                    break;
                case "news":
                    break;
            }
            return counts;
        },
        async listRowsPage(query) {
            // Server-paginated heavy lists (Stage 4). Search runs on
            // Arabic-normalized text (translate إأآةى -> اااهي, matching
            // normalizeListSearch) so «الاهلي» finds «الأهلي» like the
            // old client filter did. Matches additionally join team and
            // competition names — the haystack the UI always searched.
            const t = table(query.collection);
            const needle = normalizeListSearch(query.q);
            const pattern = `%${needle.replace(/[%_\\]/g, "\\$&")}%`;
            const normalized = (column: any) =>
                sql`translate(lower(coalesce(${column}::text, '')), 'إأآةى', 'اااهي') like ${pattern} escape '\\'`;
            const conditions: any[] = [isNull(t.deletedAt)];
            for (const [field, value] of Object.entries(query.filters)) {
                if (field === "competitionId") continue; // virtual, joined below
                conditions.push(eq(t[field], value));
            }
            const orderColumn = t[query.sort];
            const ordering = [
                query.dir === "asc" ? asc(orderColumn) : desc(orderColumn),
                asc(t.id),
            ];
            const limit = query.pageSize;
            const offset = (query.page - 1) * query.pageSize;

            if (query.collection === "matches") {
                const home = alias(schema.teams, "home_team");
                const away = alias(schema.teams, "away_team");
                const joined = (base: any) =>
                    base
                        .from(schema.matches)
                        .leftJoin(home, eq(home.id, schema.matches.homeTeamId))
                        .leftJoin(away, eq(away.id, schema.matches.awayTeamId))
                        .leftJoin(schema.groups, eq(schema.groups.id, schema.matches.groupId))
                        .leftJoin(schema.stages, eq(schema.stages.id, schema.groups.stageId))
                        .leftJoin(schema.seasons, eq(schema.seasons.id, schema.stages.seasonId))
                        .leftJoin(
                            schema.competitions,
                            eq(schema.competitions.id, schema.seasons.competitionId),
                        );
                if (query.filters.competitionId) {
                    conditions.push(eq(schema.competitions.id, query.filters.competitionId));
                }
                if (needle) {
                    conditions.push(
                        or(
                            normalized(home.name),
                            normalized(away.name),
                            normalized(schema.competitions.name),
                            normalized(schema.groups.name),
                            normalized(schema.matches.venueName),
                        ),
                    );
                }
                const where = and(...conditions);
                const [rows, totals] = await Promise.all([
                    joined(db.select(columns("matches")))
                        .where(where)
                        .orderBy(...ordering)
                        .limit(limit)
                        .offset(offset),
                    joined(db.select({ value: count() })).where(where),
                ]);
                return { rows, total: Number(totals[0]?.value ?? 0) };
            }

            if (needle) {
                const searchColumns: Record<string, string[]> = {
                    teams: ["name", "nameEn", "squadLabel", "slug"],
                    clubs: ["name", "nameEn", "city", "slug", "regionLabel"],
                    venues: ["name", "slug", "area", "address"],
                    news: ["title", "excerpt", "slug"],
                    participations: ["id", "groupId", "teamId"],
                };
                const cols = (searchColumns[query.collection] ?? ["id"]).map((name) =>
                    normalized(t[name]),
                );
                // Teams also match their club's name (old client haystack).
                if (query.collection === "teams") {
                    const where = and(...conditions, or(...cols, normalized(schema.clubs.name)));
                    const [rows, totals] = await Promise.all([
                        db
                            .select(columns("teams"))
                            .from(schema.teams)
                            .leftJoin(schema.clubs, eq(schema.clubs.id, schema.teams.clubId))
                            .where(where)
                            .orderBy(...ordering)
                            .limit(limit)
                            .offset(offset),
                        db
                            .select({ value: count() })
                            .from(schema.teams)
                            .leftJoin(schema.clubs, eq(schema.clubs.id, schema.teams.clubId))
                            .where(where),
                    ]);
                    return { rows, total: Number(totals[0]?.value ?? 0) };
                }
                conditions.push(or(...cols));
            }
            const where = and(...conditions);
            const [rows, totals] = await Promise.all([
                db
                    .select(columns(query.collection))
                    .from(t)
                    .where(where)
                    .orderBy(...ordering)
                    .limit(limit)
                    .offset(offset),
                db.select({ value: count() }).from(t).where(where),
            ]);
            return { rows, total: Number(totals[0]?.value ?? 0) };
        },
        async dashboardCounts() {
            const countLive = async (collection: AdminCollection): Promise<number> => {
                const t = table(collection);
                const rows = await db.select({ value: count() }).from(t).where(isNull(t.deletedAt));
                return Number(rows[0]?.value ?? 0);
            };
            const m = schema.matches;
            // Only heavy collections need COUNT(*): reference rows are
            // already loaded by the lite seed, so counting them again
            // was 8 extra Neon round trips on every cold dashboard
            // open (round 4 slowness). loadAdminLiteFromDb derives
            // reference counts from the loaded rows.
            const [countsList, bucketRows, categoryRows, monthRows] = await Promise.all([
                Promise.all(
                    ADMIN_HEAVY_COLLECTIONS.map((collection) => countLive(collection)),
                ),
                // Overview buckets exactly as countMatchStatuses defines
                // them, computed in SQL so the lite seed stays lite.
                db
                    .select({
                        live: sql<number>`count(*) filter (where ${m.status} = 'live')`,
                        finished: sql<number>`count(*) filter (where ${m.status} in ('finished','forfeit','awarded','appeal_pending'))`,
                        upcoming: sql<number>`count(*) filter (where ${m.status} = 'scheduled' and ${m.startsAt} >= now())`,
                        total: count(),
                    })
                    .from(m)
                    .where(isNull(m.deletedAt)),
                db
                    .select({ categoryId: schema.newsArticles.categoryId, value: count() })
                    .from(schema.newsArticles)
                    .where(isNull(schema.newsArticles.deletedAt))
                    .groupBy(schema.newsArticles.categoryId),
                db
                    .select({
                        month: sql<string>`to_char(${m.startsAt} at time zone 'UTC', 'YYYY-MM')`,
                        total: count(),
                        finished: sql<number>`count(*) filter (where ${m.status} = 'finished')`,
                        scheduled: sql<number>`count(*) filter (where ${m.status} = 'scheduled')`,
                    })
                    .from(m)
                    .where(isNull(m.deletedAt))
                    .groupBy(sql`1`)
                    .orderBy(sql`1`),
            ]);
            const counts: Partial<Record<AdminCollection, number>> = {};
            ADMIN_HEAVY_COLLECTIONS.forEach((collection, index) => {
                counts[collection] = countsList[index];
            });
            const bucket = bucketRows[0] ?? { live: 0, finished: 0, upcoming: 0, total: 0 };
            const live = Number(bucket.live);
            const finished = Number(bucket.finished);
            const upcoming = Number(bucket.upcoming);
            const total = Number(bucket.total);
            return {
                counts,
                matchStatusCounts: {
                    live,
                    finished,
                    upcoming,
                    awaitingResult: Math.max(0, total - live - finished - upcoming),
                    total,
                },
                newsCategoryCounts: Object.fromEntries(
                    categoryRows.map((row: any) => [row.categoryId, Number(row.value)]),
                ),
                matchesByMonth: monthRows.map((row: any) => ({
                    month: row.month,
                    total: Number(row.total),
                    finished: Number(row.finished),
                    scheduled: Number(row.scheduled),
                    other: Number(row.total) - Number(row.finished) - Number(row.scheduled),
                })),
            };
        },
        async listAgeGroups() {
            return db
                .select({ code: schema.ageGroups.code, label: schema.ageGroups.label })
                .from(schema.ageGroups);
        },
        async listAudit(limit) {
            const a = schema.auditLog;
            return db
                .select({
                    id: a.id,
                    at: a.at,
                    action: a.action,
                    collection: a.collection,
                    entityId: a.entityId,
                    label: a.label,
                    actorLabel: a.actorLabel,
                })
                .from(a)
                .orderBy(desc(a.at))
                .limit(limit);
        },
        async writeBatch(ops) {
            const queries = ops.map((op): any => {
                switch (op.kind) {
                    case "upsert": {
                        const t = table(op.collection);
                        const set: Row = { ...op.row };
                        // Identity and original creation time never change.
                        delete set.id;
                        delete set.createdAt;
                        if (op.expectedVersion === null) {
                            // Create-only: never overwrite an existing
                            // (or soft-deleted) row with the same id.
                            // The conflict target is the id ONLY: a
                            // duplicate slug/participation/season must
                            // throw 23505 (mapped to a clear message),
                            // not be swallowed by a target-less
                            // onConflictDoNothing into a phantom audit
                            // row and a misleading stale-tab error.
                            return db
                                .insert(t)
                                .values(op.row)
                                .onConflictDoNothing({ target: t.id });
                        }
                        if (typeof op.expectedVersion === "number") {
                            // The optimistic lock itself: the update
                            // applies only while the stored version is
                            // still the one the caller read. A delete
                            // or another save bumps it first and this
                            // becomes a no-op the service reports 409.
                            return db
                                .insert(t)
                                .values(op.row)
                                .onConflictDoUpdate({
                                    target: t.id,
                                    set,
                                    setWhere: sql`${t.version} = ${op.expectedVersion}`,
                                });
                        }
                        return db
                            .insert(t)
                            .values(op.row)
                            .onConflictDoUpdate({ target: t.id, set });
                    }
                    case "softDelete": {
                        const t = table(op.collection);
                        const condition =
                            typeof op.expectedVersion === "number"
                                ? and(
                                      eq(t.id, op.id),
                                      eq(t.version, op.expectedVersion),
                                      isNull(t.deletedAt),
                                  )
                                : eq(t.id, op.id);
                        return db
                            .update(t)
                            .set({
                                deletedAt: op.at,
                                updatedAt: op.at,
                                ...(typeof op.expectedVersion === "number"
                                    ? { version: op.expectedVersion + 1 }
                                    : {}),
                            })
                            .where(condition);
                    }
                    case "upsertAgeGroup":
                        return db
                            .insert(schema.ageGroups)
                            .values({ code: op.code, label: op.label })
                            .onConflictDoUpdate({
                                target: schema.ageGroups.code,
                                set: { label: op.label },
                            });
                    case "audit":
                        return db.insert(schema.auditLog).values(op.entry).onConflictDoNothing();
                }
            });
            await db.batch(queries as [any, ...any[]]);
        },
    };
    /* eslint-enable @typescript-eslint/no-explicit-any */
}

/** Port for the configured database, or null in local-overlay mode. */
export function getAdminDbPort(): AdminDbPort | null {
    if (!hasDatabaseUrl()) return null;
    return createDrizzleAdminPort(getDb());
}
