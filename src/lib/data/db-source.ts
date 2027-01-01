// Public-site dataset source: Neon Postgres when DATABASE_URL is
// configured, the local imported snapshot otherwise — and also when
// the database is unreachable, unseeded, or too slow, so a database
// problem can never take the build, a preview, or the live site down.
// The fallback is the WHOLE local dataset, never a mix of the two.
//
// Caching (Next 16 Cache Components, enabled in next.config.ts): the
// loaded dataset is TWO 'use cache' entries revalidated DAILY — a
// core entry (everything except news) carrying the competitions /
// clubs-teams / matches tags, and a news entry carrying only the
// news tag (see cache-tags.ts for the taxonomy and its honest
// limits). Daily revalidation is safe for freshness because every
// dashboard mutation expires the saved kind's tag with { expire: 0 },
// so dashboard edits appear immediately; the daily revalidation is
// only a backstop for changes made outside the dashboard. A news
// save therefore re-renders only pages that read the news entry
// (news pages, home latest-news, club news, search, sitemap); match
// / club / team / competition / venue pages read the core entry only
// and are untouched. A core-kind save still expires the whole core
// entry — those kinds are joined together by every core page.
//
// Both entries load through the SAME loadPublicDataset / fetchDbRows
// path, so splitting the cache does not double Neon traffic: a save
// expires one entry, that entry's revalidation is one delta refresh
// against the shared in-process snapshot (see fetchDbRowsOnce), and
// concurrent revalidations of both entries share one in-flight load.
// A full load is ~3.5 MB of rows (measured from the imported
// snapshot, narrow columns); only a cold process or the daily
// backstop pays the full pull. A failed load retries after a
// minute and, on a warm process, the last good database dataset
// serves meanwhile instead of the old snapshot (see
// PUBLIC_DATASET_UNAVAILABLE_CACHE_LIFE).
//
// Transfer shape: fetchDbRows selects only the columns db-rows.ts
// reads (no audit timestamps, no import provenance), filters
// soft-deleted rows and non-public roster entries in SQL, and only
// fetches persons a public roster entry or coach assignment
// references — non-public players never leave Neon at all.
//
// DATABASE_URL comes from the environment only (see src/db/index.ts);
// it is never logged, and neither are raw database error messages,
// which can embed connection details.
//
// INTERNAL: only files inside src/lib/data may import this module.

import { cacheLife, cacheTag } from "next/cache";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";

import { getDb, hasDatabaseUrl } from "@/db/index";
import {
    ageGroups,
    clubs,
    coachAssignments,
    competitions,
    governorates,
    groups,
    matches,
    newsArticles,
    newsCategories,
    participations,
    persons,
    rosterEntries,
    seasons,
    stages,
    teams,
    venues,
} from "@/db/schema";
import type { Dataset } from "./adapter";
import { CORE_CACHE_TAGS, NEWS_CACHE_TAG } from "./cache-tags";
import { datasetFromDbRows, splitDatasetNews, type DbRows, type NewsSlice } from "./db-rows";

/**
 * Cache lifetime of a successful database load: revalidate daily,
 * expire after a week without traffic. Dashboard mutations clear
 * the entry by tag, so edits still appear immediately.
 */
export const PUBLIC_DATASET_CACHE_LIFE = {
    stale: 300,
    revalidate: 86_400,
    expire: 604_800,
};

/**
 * Cache lifetime when the local snapshot is serving because the
 * database is not configured or this is the build prerender: retry
 * after 15 minutes. Neither case touches Neon, so the longer wait
 * only bounds how soon a fresh deploy picks the database up.
 */
export const PUBLIC_DATASET_RETRY_CACHE_LIFE = {
    stale: 300,
    revalidate: 900,
    expire: 3_600,
};

/**
 * Cache lifetime when the database IS configured but the load failed
 * (unreachable, timed out, unseeded) — or when the last good database
 * dataset is serving through a failure. This used to be 15 minutes
 * too, and that was a root cause of the 2027-01-01 QA findings: one
 * transient Neon hiccup during a revalidation replaced the live
 * dataset with the old imported snapshot for a quarter of an hour, so
 * dashboard-added clubs/teams/news/competitions vanished from section
 * search, general search flipped to «لا توجد نتائج», and their direct
 * pages 404'd — then everything reappeared on its own. A failure is
 * not content and must not be cached like content: retry after a
 * minute. Transfer cost is bounded because the retry is one delta
 * refresh (kilobytes) on success and a fast-failing query on failure,
 * and only while visitors are actually arriving.
 */
export const PUBLIC_DATASET_UNAVAILABLE_CACHE_LIFE = {
    stale: 300,
    revalidate: 60,
    expire: 300,
};

/** How long a database load may take before the local snapshot serves. */
export const DB_LOAD_TIMEOUT_MS = 10_000;

export type PublicDatasetResult =
    | {
          origin: "database";
          loadedAt: number;
          dataset: Dataset;
          /** True when this is the last good load serving through a
           * fresh failure: correct-but-possibly-stale beats the old
           * imported snapshot, and the cache lifetime stays short so
           * recovery is picked up within a minute. */
          stale?: boolean;
      }
    | { origin: "local"; reason: "not-configured" | "unavailable" | "build" };

/**
 * Which cache lifetime a load result gets. Pure: unit-tested.
 * A fresh database load revalidates daily (dashboard saves expire
 * the tag); anything degraded retries within a minute; build /
 * not-configured keep the 15-minute retry.
 */
export function cacheLifeForResult(result: PublicDatasetResult): typeof PUBLIC_DATASET_CACHE_LIFE {
    if (result.origin === "database") {
        return result.stale ? PUBLIC_DATASET_UNAVAILABLE_CACHE_LIFE : PUBLIC_DATASET_CACHE_LIFE;
    }
    return result.reason === "unavailable"
        ? PUBLIC_DATASET_UNAVAILABLE_CACHE_LIFE
        : PUBLIC_DATASET_RETRY_CACHE_LIFE;
}

/**
 * True while `next build` is prerendering. The build must never wait
 * on the database: hundreds of pages each triggering a full-table
 * load (16 parallel queries, multi-MB result) across build workers
 * can stall a deploy for tens of minutes. Pages prerender from the
 * local snapshot; the first runtime revalidation after deploy reads
 * the live database (the build entry uses the 15-minute retry
 * lifetime, so that happens soon after deploy, not a day later).
 */
export function isBuildPhase(env: Record<string, string | undefined> = process.env): boolean {
    return env.NEXT_PHASE === "phase-production-build";
}

/**
 * Coalesces concurrent calls into one in-flight load per process:
 * while a load is pending, every caller gets the same promise; the
 * slot clears when it settles, so the next call loads fresh. This
 * sits under the 'use cache' entry as a second line of defence —
 * concurrent cache-miss/revalidation executions in one process
 * share a single multi-MB Neon transfer instead of duplicating it.
 *
 * Known window: a caller that joins a load started just before a
 * dashboard mutation can receive pre-mutation rows. The same race
 * exists without dedupe (the earlier load can repopulate the cache
 * after the tag invalidation); dedupe only makes the joining caller
 * share it. The window is one load's duration, and the next
 * dashboard save invalidates by tag again.
 */
export function createInFlightDeduper<T>(load: () => Promise<T>): () => Promise<T> {
    let inFlight: Promise<T> | null = null;
    return () => {
        if (inFlight) return inFlight;
        const promise = (async () => load())();
        inFlight = promise;
        const clear = () => {
            if (inFlight === promise) inFlight = null;
        };
        promise.then(clear, clear);
        return promise;
    };
}

// ---------------------------------------------------------------------------
// Table specs + delta refresh
//
// A full pull is ~3.5 MB. It used to happen on EVERY dashboard save:
// the save invalidates the cache tag, the next public visit re-pulled
// all fifteen tables to reflect what is usually a one-row edit — 50
// saves a day with visits between them ≈ 5.3 GB/month, over Neon's
// whole free transfer allowance. Now the process keeps the last
// pulled rows plus a watermark (the database clock at pull time); a
// revalidation fetches only rows whose updated_at moved past the
// watermark (soft-deletes and roster un-publishes included, via the
// deleted_at/is_public the delta select carries) and merges them in.
// A one-row edit then costs kilobytes, not megabytes, and visibility
// stays immediate — no coalescing delay for the admin to wonder about.
//
// Safety nets, because a wrong delta would serve wrong data quietly:
// - a 2-minute overlap behind the watermark re-fetches rows that
//   committed while the previous pull was in flight (merge is
//   idempotent upsert-by-id);
// - one UNION count query verifies every merged table length against
//   the database; any mismatch (hard delete, a write that forgot
//   updated_at, a missed row) discards the delta and full-pulls;
// - a full pull at least every 24h bounds divergence from content
//   edits made by direct SQL without touching updated_at (dashboard
//   writes and the seed script always stamp it);
// - persons are still fetched referenced-only on every load (privacy:
//   a soft-deleted/unreferenced person must disappear immediately,
//   not at the next full pull), and ageGroups (tiny, no audit
//   columns) are fetched whole.
// Cold process = no snapshot = full pull, exactly as before; the
// Next data cache still shields repeat visits across instances.
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

/** Tables merged by delta, keyed as in DbRows. */
export const DELTA_TABLE_KEYS = [
    "governorates",
    "clubs",
    "teams",
    "venues",
    "competitions",
    "seasons",
    "stages",
    "groups",
    "participations",
    "matches",
    "rosterEntries",
    "coachAssignments",
    "newsCategories",
    "newsArticles",
] as const;
export type DeltaTableKey = (typeof DELTA_TABLE_KEYS)[number];

/** Re-fetch window behind the watermark (in-flight commit guard). */
export const DELTA_OVERLAP_MS = 120_000;
/** Force a full pull at least this often, delta or not. */
export const FULL_PULL_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Merge changed rows into the previous snapshot. A delta row with
 * deletedAt set — or a roster row no longer public — removes the row;
 * anything else upserts by id (the deletedAt marker itself is not
 * part of the public row shape and is stripped). Pure: unit-tested.
 */
export function mergeDeltaRows(
    previous: DbRows,
    delta: Partial<Record<DeltaTableKey, readonly Row[]>>,
    ageGroups: DbRows["ageGroups"],
    persons: DbRows["persons"],
): DbRows {
    const merged = { ...previous, ageGroups, persons } as Record<string, unknown>;
    for (const key of DELTA_TABLE_KEYS) {
        const changed = delta[key];
        if (!changed || changed.length === 0) continue;
        const byId = new Map<string, Row>(
            (previous[key] as Row[]).map((row) => [row.id as string, row]),
        );
        for (const row of changed) {
            const id = row.id as string;
            const removed =
                row.deletedAt !== null && row.deletedAt !== undefined
                    ? true
                    : key === "rosterEntries" && row.isPublic !== true;
            if (removed) {
                byId.delete(id);
            } else {
                const publicRow = { ...row };
                delete publicRow.deletedAt;
                byId.set(id, publicRow);
            }
        }
        merged[key] = [...byId.values()];
    }
    return merged as DbRows;
}

/** True when a delta refresh may replace a full pull. */
export function shouldUseDelta(snapshot: { fullPullAtMs: number } | null, nowMs: number): boolean {
    return snapshot !== null && nowMs - snapshot.fullPullAtMs < FULL_PULL_MAX_AGE_MS;
}

type PublicSnapshot = { rows: DbRows; watermarkMs: number; fullPullAtMs: number };
let publicSnapshot: PublicSnapshot | null = null;

/** Test hook: forget the in-process snapshot (next load full-pulls). */
export function resetPublicSnapshotForTests(): void {
    publicSnapshot = null;
    lastGoodDataset = null;
}

/**
 * The last successful database load in this process. When a fresh
 * load fails, this serves (marked stale) instead of the imported
 * local snapshot: it contains every dashboard addition up to the
 * last success, while the snapshot predates them all — serving the
 * snapshot is what made new entities vanish and 404 during a Neon
 * hiccup (2027-01-01 QA). A cold process has none and falls back to
 * the snapshot exactly as before.
 */
let lastGoodDataset: Extract<PublicDatasetResult, { origin: "database" }> | null = null;

/* eslint-disable @typescript-eslint/no-explicit-any */
type TableSpec = {
    key: DeltaTableKey;
    /** Physical table name for the count-verification query. */
    sqlName: string;
    table: any;
    columns: Record<string, any>;
    /** Extra full-pull filter (roster privacy); delta rows carry the flag instead. */
    fullWhere?: any;
    /** Extra count filter matching the full pull's row set. */
    countWhereSql?: string;
};

const TABLE_SPECS: TableSpec[] = [
    {
        key: "governorates",
        sqlName: "governorates",
        table: governorates,
        columns: { id: governorates.id, slug: governorates.slug, name: governorates.name },
    },
    {
        key: "clubs",
        sqlName: "clubs",
        table: clubs,
        columns: {
            id: clubs.id,
            slug: clubs.slug,
            name: clubs.name,
            nameIsRecorded: clubs.nameIsRecorded,
            regionLabel: clubs.regionLabel,
            declaredTeamCount: clubs.declaredTeamCount,
            nameEn: clubs.nameEn,
            governorateId: clubs.governorateId,
            city: clubs.city,
            description: clubs.description,
            logoUrl: clubs.logoUrl,
        },
    },
    {
        key: "teams",
        sqlName: "teams",
        table: teams,
        columns: {
            id: teams.id,
            slug: teams.slug,
            name: teams.name,
            nameEn: teams.nameEn,
            shortName: teams.shortName,
            clubId: teams.clubId,
            country: teams.country,
            squadLabel: teams.squadLabel,
            logoUrl: teams.logoUrl,
        },
    },
    {
        key: "venues",
        sqlName: "venues",
        table: venues,
        columns: {
            id: venues.id,
            slug: venues.slug,
            name: venues.name,
            address: venues.address,
            area: venues.area,
            governorateId: venues.governorateId,
            latitude: venues.latitude,
            longitude: venues.longitude,
            mapUrl: venues.mapUrl,
            imageUrl: venues.imageUrl,
            description: venues.description,
            capacity: venues.capacity,
            courtType: venues.courtType,
            surface: venues.surface,
            facilities: venues.facilities,
            openingHours: venues.openingHours,
        },
    },
    {
        key: "competitions",
        sqlName: "competitions",
        table: competitions,
        columns: {
            id: competitions.id,
            slug: competitions.slug,
            name: competitions.name,
            nameEn: competitions.nameEn,
            gender: competitions.gender,
            scope: competitions.scope,
            ageGroupCode: competitions.ageGroupCode,
            governorateId: competitions.governorateId,
            logoUrl: competitions.logoUrl,
            description: competitions.description,
        },
    },
    {
        key: "seasons",
        sqlName: "seasons",
        table: seasons,
        columns: {
            id: seasons.id,
            competitionId: seasons.competitionId,
            label: seasons.label,
            startDate: seasons.startDate,
            endDate: seasons.endDate,
            isCurrent: seasons.isCurrent,
        },
    },
    {
        key: "stages",
        sqlName: "stages",
        table: stages,
        columns: {
            id: stages.id,
            seasonId: stages.seasonId,
            name: stages.name,
            type: stages.type,
            order: stages.order,
            scoringRules: stages.scoringRules,
            tieBreakers: stages.tieBreakers,
            linkedStageId: stages.linkedStageId,
        },
    },
    {
        key: "groups",
        sqlName: "groups",
        table: groups,
        columns: {
            id: groups.id,
            stageId: groups.stageId,
            name: groups.name,
            order: groups.order,
            zones: groups.zones,
            isProvisional: groups.isProvisional,
            notes: groups.notes,
        },
    },
    {
        key: "participations",
        sqlName: "participations",
        table: participations,
        columns: {
            id: participations.id,
            groupId: participations.groupId,
            teamId: participations.teamId,
        },
    },
    {
        key: "matches",
        sqlName: "matches",
        table: matches,
        columns: {
            id: matches.id,
            groupId: matches.groupId,
            round: matches.round,
            homeTeamId: matches.homeTeamId,
            awayTeamId: matches.awayTeamId,
            venueId: matches.venueId,
            venueName: matches.venueName,
            startsAt: matches.startsAt,
            startsAtIsDateOnly: matches.startsAtIsDateOnly,
            status: matches.status,
            statusNote: matches.statusNote,
            homeScore: matches.homeScore,
            awayScore: matches.awayScore,
            quarterScores: matches.quarterScores,
            period: matches.period,
            postponedTo: matches.postponedTo,
            forfeitedByTeamId: matches.forfeitedByTeamId,
            // sourceName/sourceUrl ARE rendered publicly (match page
            // source link), so they stay selected.
            sourceName: matches.sourceName,
            sourceUrl: matches.sourceUrl,
        },
    },
    {
        key: "rosterEntries",
        sqlName: "roster_entries",
        table: rosterEntries,
        columns: {
            id: rosterEntries.id,
            seasonId: rosterEntries.seasonId,
            teamId: rosterEntries.teamId,
            personId: rosterEntries.personId,
            jerseyNumber: rosterEntries.jerseyNumber,
            position: rosterEntries.position,
            isPublic: rosterEntries.isPublic,
        },
        // Privacy in SQL: non-public players (many are minors) are
        // never transferred on a full pull. Delta rows for a row that
        // STOPPED being public carry only its id + flags (see
        // fetchDeltaRows) so the merge can remove it.
        fullWhere: eq(rosterEntries.isPublic, true),
        countWhereSql: " AND is_public",
    },
    {
        key: "coachAssignments",
        sqlName: "coach_assignments",
        table: coachAssignments,
        columns: {
            id: coachAssignments.id,
            seasonId: coachAssignments.seasonId,
            teamId: coachAssignments.teamId,
            personId: coachAssignments.personId,
            role: coachAssignments.role,
        },
    },
    {
        key: "newsCategories",
        sqlName: "news_categories",
        table: newsCategories,
        columns: {
            id: newsCategories.id,
            slug: newsCategories.slug,
            name: newsCategories.name,
        },
    },
    {
        key: "newsArticles",
        sqlName: "news_articles",
        table: newsArticles,
        columns: {
            id: newsArticles.id,
            slug: newsArticles.slug,
            title: newsArticles.title,
            excerpt: newsArticles.excerpt,
            body: newsArticles.body,
            categoryId: newsArticles.categoryId,
            competitionId: newsArticles.competitionId,
            clubId: newsArticles.clubId,
            teamId: newsArticles.teamId,
            imageUrl: newsArticles.imageUrl,
            publishedAt: newsArticles.publishedAt,
            // Rendered publicly (article source link/byline).
            sourceName: newsArticles.sourceName,
            sourceUrl: newsArticles.sourceUrl,
        },
    },
];
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Persons referenced by a public roster entry or coach assignment, only. */
async function fetchReferencedPersons(
    rosterRows: readonly { personId: string }[],
    coachRows: readonly { personId: string }[],
): Promise<DbRows["persons"]> {
    const db = getDb();
    const referencedPersonIds = [
        ...new Set([
            ...rosterRows.map((row) => row.personId),
            ...coachRows.map((row) => row.personId),
        ]),
    ];
    const personRows: DbRows["persons"] = [];
    // Chunked so a large roster cannot build an unbounded IN list.
    for (let start = 0; start < referencedPersonIds.length; start += 500) {
        const chunk = referencedPersonIds.slice(start, start + 500);
        personRows.push(
            ...(await db
                .select({ id: persons.id, displayName: persons.displayName })
                .from(persons)
                .where(and(isNull(persons.deletedAt), inArray(persons.id, chunk)))),
        );
    }
    return personRows;
}

async function fetchAgeGroups(): Promise<DbRows["ageGroups"]> {
    return getDb().select({ code: ageGroups.code, label: ageGroups.label }).from(ageGroups);
}

/** The database clock: the watermark must be in DB time, not ours. */
async function fetchDbNowMs(): Promise<number> {
    const result = (await getDb().execute(sql`SELECT now() AS now`)) as unknown as {
        rows: { now: string | Date }[];
    };
    const value = result.rows[0]?.now;
    const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
    if (!Number.isFinite(ms)) throw new Error("database clock unreadable");
    return ms;
}

/** One UNION query: live row count per delta table (+ age_groups). */
async function fetchLiveCounts(): Promise<Map<string, number>> {
    const parts = TABLE_SPECS.map(
        (spec) =>
            `SELECT '${spec.key}' AS k, count(*)::int AS c FROM ${spec.sqlName} WHERE deleted_at IS NULL${spec.countWhereSql ?? ""}`,
    );
    parts.push(`SELECT 'ageGroups' AS k, count(*)::int AS c FROM age_groups`);
    const result = (await getDb().execute(sql.raw(parts.join(" UNION ALL ")))) as unknown as {
        rows: { k: string; c: number }[];
    };
    return new Map(result.rows.map((row) => [row.k, Number(row.c)]));
}

async function fetchFullRows(): Promise<DbRows> {
    const db = getDb();
    const [ageGroupRows, ...tableRows] = await Promise.all([
        fetchAgeGroups(),
        ...TABLE_SPECS.map((spec) =>
            db
                .select(spec.columns)
                .from(spec.table)
                .where(
                    spec.fullWhere
                        ? and(isNull(spec.table.deletedAt), spec.fullWhere)
                        : isNull(spec.table.deletedAt),
                ),
        ),
    ]);
    const rows = { ageGroups: ageGroupRows } as Record<string, unknown>;
    TABLE_SPECS.forEach((spec, index) => {
        rows[spec.key] = tableRows[index];
    });
    rows.persons = await fetchReferencedPersons(
        rows.rosterEntries as { personId: string }[],
        rows.coachAssignments as { personId: string }[],
    );
    return rows as DbRows;
}

/**
 * Changed rows since the watermark. Roster rows that stopped being
 * public are reduced to id+flags before leaving this function: their
 * contents (a minor's team/jersey) must not ride along just so the
 * merge can drop them.
 */
async function fetchDeltaRows(sinceMs: number): Promise<Partial<Record<DeltaTableKey, Row[]>>> {
    const db = getDb();
    const since = new Date(sinceMs);
    const tableRows = await Promise.all(
        TABLE_SPECS.map((spec) =>
            db
                .select({ ...spec.columns, deletedAt: spec.table.deletedAt })
                .from(spec.table)
                .where(gt(spec.table.updatedAt, since)),
        ),
    );
    const delta: Partial<Record<DeltaTableKey, Row[]>> = {};
    TABLE_SPECS.forEach((spec, index) => {
        const rows = tableRows[index] as Row[];
        delta[spec.key] =
            spec.key === "rosterEntries"
                ? rows.map((row) =>
                      row.isPublic === true && !row.deletedAt
                          ? row
                          : { id: row.id, isPublic: row.isPublic, deletedAt: row.deletedAt },
                  )
                : rows;
    });
    return delta;
}

/**
 * Reads every public table (Neon HTTP: one request each), selecting
 * only the columns in DbRows and filtering soft-deleted rows in SQL —
 * or, when this process already holds a snapshot, only the rows that
 * changed since it was taken (see the delta-refresh notes above).
 */
async function fetchDbRowsOnce(): Promise<DbRows> {
    const dbNowMs = await fetchDbNowMs();
    const snapshot = publicSnapshot;
    if (snapshot && shouldUseDelta(snapshot, Date.now())) {
        const [delta, ageGroupRows, counts] = await Promise.all([
            fetchDeltaRows(snapshot.watermarkMs - DELTA_OVERLAP_MS),
            fetchAgeGroups(),
            fetchLiveCounts(),
        ]);
        const merged = mergeDeltaRows(snapshot.rows, delta, ageGroupRows, snapshot.rows.persons);
        const countsMatch =
            merged.ageGroups.length === counts.get("ageGroups") &&
            DELTA_TABLE_KEYS.every((key) => merged[key].length === counts.get(key));
        if (countsMatch) {
            merged.persons = await fetchReferencedPersons(
                merged.rosterEntries,
                merged.coachAssignments,
            );
            publicSnapshot = {
                rows: merged,
                watermarkMs: dbNowMs,
                fullPullAtMs: snapshot.fullPullAtMs,
            };
            return merged;
        }
        // Divergence (hard delete / missed updated_at): fall through
        // to a full pull and rebuild the snapshot from truth.
    }
    const rows = await fetchFullRows();
    publicSnapshot = { rows, watermarkMs: dbNowMs, fullPullAtMs: Date.now() };
    return rows;
}

/** fetchDbRowsOnce, coalesced across concurrent callers (see above). */
export const fetchDbRows: () => Promise<DbRows> = createInFlightDeduper(fetchDbRowsOnce);

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            const error = new Error(`Database load timed out after ${timeoutMs}ms`);
            error.name = "DbLoadTimeoutError";
            reject(error);
        }, timeoutMs);
        promise.then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (error: unknown) => {
                clearTimeout(timer);
                reject(error instanceof Error ? error : new Error(String(error)));
            },
        );
    });
}

export type LoadPublicDatasetDeps = {
    fetchRows?: () => Promise<DbRows>;
    isConfigured?: () => boolean;
    isBuild?: () => boolean;
    timeoutMs?: number;
    /** Injectable pause between the two fetch attempts (tests). */
    sleep?: (ms: number) => Promise<void>;
};

/**
 * One uncached load. Never throws. A fast fetch failure (Neon cold
 * start, dropped connection) is retried once — a single transient
 * error must not flip the whole public site to old data. A timeout
 * is not retried (the visitor already waited the full budget, and
 * the in-flight load may still land and warm the snapshot). On
 * final failure the last good database dataset serves marked stale
 * when this process has one; only a cold process falls back to the
 * local snapshot marker.
 */
export async function loadPublicDataset(
    deps: LoadPublicDatasetDeps = {},
): Promise<PublicDatasetResult> {
    if ((deps.isBuild ?? isBuildPhase)()) {
        return { origin: "local", reason: "build" };
    }
    const isConfigured = deps.isConfigured ?? hasDatabaseUrl;
    if (!isConfigured()) {
        return { origin: "local", reason: "not-configured" };
    }
    const fetchRows = deps.fetchRows ?? fetchDbRows;
    const sleep =
        deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            const rows = await withTimeout(fetchRows(), deps.timeoutMs ?? DB_LOAD_TIMEOUT_MS);
            const result: Extract<PublicDatasetResult, { origin: "database" }> = {
                origin: "database",
                loadedAt: Date.now(),
                dataset: datasetFromDbRows(rows),
            };
            lastGoodDataset = result;
            return result;
        } catch (error) {
            lastError = error;
            const timedOut = error instanceof Error && error.name === "DbLoadTimeoutError";
            // datasetFromDbRows failures (unseeded/broken rows) are
            // deterministic: retrying fetches the same rows. Only a
            // fetch-level failure earns the second attempt, which we
            // detect by the conversion never having run — simplest
            // honest proxy: retry unless timeout or the empty-table
            // guard fired.
            const deterministic = error instanceof Error && /empty core table/.test(error.message);
            if (timedOut || deterministic || attempt === 1) break;
            await sleep(500);
        }
    }
    // Name only: messages can embed the connection string/host.
    console.warn(
        lastGoodDataset
            ? "[data] database read failed; serving the last good database dataset"
            : "[data] database read failed; serving the local snapshot instead",
        lastError instanceof Error ? lastError.name : "UnknownError",
    );
    if (lastGoodDataset) return { ...lastGoodDataset, stale: true };
    return { origin: "local", reason: "unavailable" };
}

/**
 * The core slice as cached: the whole dataset minus news, plus the
 * article count as metadata so availability counts stay exact
 * without core readers depending on the news entry. A local result
 * carries no dataset at all — the caller serves the whole local
 * snapshot, never a mix (see store.ts).
 */
export type PublicCoreResult =
    | { origin: "database"; loadedAt: number; dataset: Dataset; newsCount: number }
    | { origin: "local"; reason: "not-configured" | "unavailable" | "build" };

/** The news slice as cached: articles + categories only. */
export type PublicNewsResult =
    | { origin: "database"; loadedAt: number; news: NewsSlice }
    | { origin: "local"; reason: "not-configured" | "unavailable" | "build" };

function applyCacheLife(result: PublicDatasetResult): void {
    cacheLife({ ...cacheLifeForResult(result) });
}

/**
 * The cached core load most of the public site uses. A successful
 * database load revalidates daily (stale content may serve while it
 * refreshes in the background); a dashboard save of a core kind
 * expires one of this entry's tags with { expire: 0 }, so edits
 * still appear immediately — while a news save, expiring only the
 * news tag, leaves this entry (and every page reading only it)
 * untouched. Degraded results (database unavailable, or last-good
 * serving through a failure) retry after a minute — a failure must
 * not be cached like content (see
 * PUBLIC_DATASET_UNAVAILABLE_CACHE_LIFE). Build/not-configured keep
 * the 15-minute retry: neither touches Neon.
 *
 * `stale` must stay at 300 (5 minutes): with Cache Components, a
 * shorter stale time excludes this entry from the route's App Shell,
 * so every page — whose header/footer read the store — blocks on
 * uncached data during prerendering (the dev overlay's
 * "Blocking Route" error).
 */
export async function loadCoreDatasetCached(): Promise<PublicCoreResult> {
    "use cache";
    cacheTag(...CORE_CACHE_TAGS);
    const result = await loadPublicDataset();
    applyCacheLife(result);
    if (result.origin === "local") return result;
    const { core } = splitDatasetNews(result.dataset);
    return {
        origin: "database",
        loadedAt: result.loadedAt,
        dataset: core,
        newsCount:
            result.dataset.source === "imported"
                ? result.dataset.news.length
                : result.dataset.newsFixtures.length,
    };
}

/**
 * The cached news load, a physically separate entry under the news
 * tag only: a news/category save expires this entry alone, and a
 * core-kind save never expires it. Same lifetimes and same shared
 * load path as the core entry (one delta refresh per revalidation,
 * in-flight loads coalesced — see the header comment), so the split
 * adds no Neon transfer beyond at most one extra small delta
 * refresh on the daily backstop when the two entries revalidate at
 * different times.
 */
export async function loadNewsSliceCached(): Promise<PublicNewsResult> {
    "use cache";
    cacheTag(NEWS_CACHE_TAG);
    const result = await loadPublicDataset();
    applyCacheLife(result);
    if (result.origin === "local") return result;
    return {
        origin: "database",
        loadedAt: result.loadedAt,
        news: splitDatasetNews(result.dataset).news,
    };
}
