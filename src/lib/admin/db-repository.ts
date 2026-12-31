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
// (venues, rosters, stats reference dashboard entities), reads filter
// them out, and re-saving the same id resurrects the row.

import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, isNull, or } from "drizzle-orm";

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
} from "@/types";
import { ADMIN_COLLECTIONS, parseAdminEntity, type AdminEntity } from "./entity-schemas";
import type { ActivityEntry, AdminCollection, AdminDataset } from "./types";

export { hasDatabaseUrl };

/** Error with an HTTP status and an Arabic message safe to show as-is. */
export class AdminDbError extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
        this.name = "AdminDbError";
    }
}

type Row = Record<string, unknown>;

export type AdminWriteOp =
    | { kind: "upsert"; collection: AdminCollection; row: Row }
    | { kind: "softDelete"; collection: AdminCollection; id: string; at: Date }
    | { kind: "upsertAgeGroup"; code: string; label: string }
    | {
          kind: "audit";
          entry: {
              id: string;
              action: "create" | "update" | "delete";
              collection: AdminCollection;
              entityId: string;
              label: string;
          };
      };

/**
 * How many live (non-soft-deleted) rows reference one entity, per
 * referencing collection. Only the counts relevant to the deleted
 * collection are queried; the rest stay 0. This is what lets the
 * server-side delete guard run on a handful of COUNT(*) queries
 * (bytes) instead of pulling all eleven tables (~6 MB of Neon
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
}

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
    /** Participation by its unique pair, including soft-deleted. */
    findParticipation(groupId: string, teamId: string): Promise<Row | null>;
    listAgeGroups(): Promise<{ code: string; label: string }[]>;
    /** Newest audit rows first. */
    listAudit(limit: number): Promise<Row[]>;
    /** Applies every op atomically (one Neon batch). */
    writeBatch(ops: AdminWriteOp[]): Promise<void>;
}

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

function mapWriteError(error: unknown): AdminDbError {
    const code = pgErrorCode(error);
    if (code === "23505") {
        return new AdminDbError(
            409,
            "فيه عنصر تاني مستخدم نفس الرابط المختصر (slug) أو نفس الارتباط الفريد. غيّر الرابط المختصر وحاول مرة أخرى.",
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
            "فيه جداول ناقصة في قاعدة البيانات. شغّل npm run db:push ثم حاول مرة أخرى.",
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
        }));
    return { dataset, activity };
}

// ---------------------------------------------------------------------------
// In-process seed cache (Neon transfer guard)
//
// One full dashboard load pulls all eleven tables (~16k rows, ~6 MB
// raw JSON at current size). On Neon's free tier the monthly transfer
// quota is what runs out first, so repeat dashboard opens within the
// TTL are served from this process cache instead of re-pulling.
//
// Trade-offs, deliberately:
// - Freshness is bounded by the TTL for changes made OUTSIDE this
//   process (another instance, direct SQL, the seed script). Writes
//   through /api/admin/entities invalidate immediately, and the
//   dashboard's "إعادة جلب البيانات" button forces a real pull
//   (?force=1), so the admin is never stuck looking at stale data
//   without a way out.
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

export const ADMIN_SEED_CACHE_TTL_MS = 5 * 60 * 1000;

type AdminSeedData = Awaited<ReturnType<typeof loadAdminFromDb>>;

let seedCache: { value: AdminSeedData; expiresAt: number } | null = null;
let seedInFlight: { generation: number; promise: Promise<AdminSeedData> } | null = null;
let seedGeneration = 0;

/** Drop the cached seed; called after every successful dashboard write. */
export function invalidateAdminSeedCache(): void {
    seedGeneration += 1;
    seedCache = null;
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
    if (!options.force && seedCache && seedCache.expiresAt > now) {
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
        options.sleep ??
        ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    const promise = (async (): Promise<AdminSeedData> => {
        let lastError: unknown;
        for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
                const value = await loadAdminFromDb(port);
                // Cache only if no write invalidated us mid-pull.
                if (generation === seedGeneration) {
                    seedCache = {
                        value,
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

export async function upsertAdminEntity(
    port: AdminDbPort,
    collection: AdminCollection,
    rawEntity: unknown,
    rawLabel: unknown,
    now: Date = new Date(),
): Promise<{ action: "create" | "update"; entity: AdminEntity }> {
    const parsed = parseAdminEntity(collection, rawEntity);
    if (!parsed.ok) throw new AdminDbError(400, parsed.error);
    let entity = parsed.entity;

    let existing = await port.findRow(collection, entity.id);
    if (!existing && collection === "participations") {
        // The (group, team) pair is unique: re-adding a previously
        // removed participation resurrects its row instead of colliding
        // with the unique index under a fresh id.
        const participation = entity as TeamParticipation;
        const byPair = await port.findParticipation(participation.groupId, participation.teamId);
        if (byPair) {
            existing = byPair;
            entity = { ...participation, id: byPair.id as string };
        }
    }
    const action: "create" | "update" = existing && !existing.deletedAt ? "update" : "create";

    const row = entityToRow(collection, entity, now);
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
    ops.push({ kind: "upsert", collection, row });
    ops.push({
        kind: "audit",
        entry: {
            id: randomUUID(),
            action,
            collection,
            entityId: entity.id,
            label: sanitizeLabel(rawLabel, entity.id),
        },
    });

    try {
        await writeWithRetry(port, ops);
    } catch (error) {
        throw mapWriteError(error);
    }

    const ageGroupsByCode = new Map<string, string>();
    if (collection === "competitions") {
        const ageGroup = (entity as Competition).ageGroup;
        if (ageGroup) ageGroupsByCode.set(ageGroup.code, ageGroup.label);
    }
    return { action, entity: rowToEntity(collection, row, ageGroupsByCode) };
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
    switch (collection) {
        case "governorates":
            if (counts.competitions > 0)
                return blocked(`لا يمكن حذف المحافظة: مرتبطة بـ ${counts.competitions} بطولة.`);
            if (counts.clubs > 0)
                return blocked(`لا يمكن حذف المحافظة: مرتبطة بـ ${counts.clubs} نادٍ.`);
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
                return blocked(
                    `لا يمكن حذف النادي: له ${counts.teams} فريق. احذف الفرق أولًا.`,
                );
            if (counts.news > 0)
                return blocked(`لا يمكن حذف النادي: مرتبط بـ ${counts.news} خبر.`);
            return { ok: true };
        case "teams":
            if (counts.matches > 0)
                return blocked(
                    `لا يمكن حذف الفريق: له ${counts.matches} مباراة. احذفها أولًا.`,
                );
            if (counts.participations > 0)
                return blocked(
                    `لا يمكن حذف الفريق: مشارك في ${counts.participations} مجموعة. أزل المشاركات أولًا.`,
                );
            if (counts.news > 0)
                return blocked(`لا يمكن حذف الفريق: مرتبط بـ ${counts.news} خبر.`);
            return { ok: true };
        case "newsCategories":
            if (counts.news > 0)
                return blocked(
                    `لا يمكن حذف التصنيف: به ${counts.news} خبر. انقل الأخبار لتصنيف آخر أولًا.`,
                );
            return { ok: true };
        case "matches":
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
): Promise<void> {
    // Server-side referential guard over the CURRENT database state,
    // re-checked here so a stale tab or a hand-made request cannot
    // orphan records. Targeted COUNT(*) queries only: this used to
    // pull all eleven tables (~6 MB) per delete just to count
    // references, which is exactly the Neon transfer we cannot spend.
    const existing = await port.findRow(collection, id);
    if (!existing || existing.deletedAt) {
        throw new AdminDbError(404, "العنصر غير موجود أصلًا في قاعدة البيانات.");
    }
    if (collection !== "matches" && collection !== "news") {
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
    }
    try {
        await writeWithRetry(port, [
            { kind: "softDelete", collection, id, at: now },
            {
                kind: "audit",
                entry: {
                    id: randomUUID(),
                    action: "delete",
                    collection,
                    entityId: id,
                    label: sanitizeLabel(rawLabel, id),
                },
            },
        ]);
    } catch (error) {
        throw mapWriteError(error);
    }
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
    matches: schema.matches,
    newsCategories: schema.newsCategories,
    news: schema.newsArticles,
};

export function createDrizzleAdminPort(db: Db): AdminDbPort {
    // The eleven tables share id/createdAt/updatedAt/deletedAt but differ
    // otherwise; the port boundary is Row-shaped on purpose, so the
    // adapter casts once here instead of threading eleven generics.
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const table = (collection: AdminCollection): any => TABLES[collection];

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
                .select()
                .from(t)
                .where(isNull(t.deletedAt))
                .orderBy(...ordering);
        },
        async findRow(collection, id) {
            const t = table(collection);
            const rows = await db.select().from(t).where(eq(t.id, id)).limit(1);
            return rows[0] ?? null;
        },
        async findParticipation(groupId, teamId) {
            const rows = await db
                .select()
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
            } = schema;
            switch (collection) {
                case "governorates":
                    [counts.competitions, counts.clubs] = await Promise.all([
                        countWhere(competitions, eq(competitions.governorateId, id)),
                        countWhere(clubs, eq(clubs.governorateId, id)),
                    ]);
                    break;
                case "competitions":
                    [counts.seasons, counts.news] = await Promise.all([
                        countWhere(seasons, eq(seasons.competitionId, id)),
                        countWhere(newsArticles, eq(newsArticles.competitionId, id)),
                    ]);
                    break;
                case "seasons":
                    counts.stages = await countWhere(stages, eq(stages.seasonId, id));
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
                    [counts.matches, counts.participations, counts.news] = await Promise.all([
                        countWhere(
                            matches,
                            or(eq(matches.homeTeamId, id), eq(matches.awayTeamId, id)),
                        ),
                        countWhere(participations, eq(participations.teamId, id)),
                        countWhere(newsArticles, eq(newsArticles.teamId, id)),
                    ]);
                    break;
                case "newsCategories":
                    counts.news = await countWhere(
                        newsArticles,
                        eq(newsArticles.categoryId, id),
                    );
                    break;
                case "matches":
                case "news":
                    break;
            }
            return counts;
        },
        async listAgeGroups() {
            return db.select().from(schema.ageGroups);
        },
        async listAudit(limit) {
            return db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.at)).limit(limit);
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
                        return db
                            .insert(t)
                            .values(op.row)
                            .onConflictDoUpdate({ target: t.id, set });
                    }
                    case "softDelete": {
                        const t = table(op.collection);
                        return db
                            .update(t)
                            .set({ deletedAt: op.at, updatedAt: op.at })
                            .where(eq(t.id, op.id));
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
