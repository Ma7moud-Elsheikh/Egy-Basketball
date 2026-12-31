// Public-site dataset source: Neon Postgres when DATABASE_URL is
// configured, the local imported snapshot otherwise — and also when
// the database is unreachable, unseeded, or too slow, so a database
// problem can never take the build, a preview, or the live site down.
// The fallback is the WHOLE local dataset, never a mix of the two.
//
// Caching (Next 16 Cache Components, enabled in next.config.ts): the
// loaded dataset is a 'use cache' entry revalidated DAILY. That is
// safe for freshness because every dashboard mutation invalidates
// PUBLIC_DATASET_CACHE_TAG with { expire: 0 }, so dashboard edits
// appear immediately; the daily revalidation is only a backstop for
// changes made outside the dashboard. It is also what keeps Neon
// transfer inside the free allowance: one load is ~3.5 MB of rows
// (measured from the imported snapshot, narrow columns), so hourly
// revalidation alone could burn ~84 MB/day per instance and the old
// 60-second revalidation burned gigabytes. A failed load retries
// after 15 minutes instead of 30 seconds (see
// PUBLIC_DATASET_RETRY_CACHE_LIFE).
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
import { and, eq, inArray, isNull } from "drizzle-orm";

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
import { datasetFromDbRows, type DbRows } from "./db-rows";

export const PUBLIC_DATASET_CACHE_TAG = "public-dataset";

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
 * Cache lifetime when the local snapshot is serving (database
 * unreachable, unseeded, not configured, or build prerender):
 * retry after 15 minutes.
 *
 * Trade-off: a shorter retry recovers the database dataset sooner
 * after Neon comes back, but every retry that reaches Neon
 * transfers rows — at the old 30 seconds, a database that accepts
 * connections but fails the load (or a quota that resets mid-day)
 * could re-burn the monthly transfer allowance within hours while
 * visitors see the same local snapshot either way. 15 minutes caps
 * that at 96 attempts/day, and a dashboard save after recovery
 * invalidates the tag and forces an immediate reload regardless.
 */
export const PUBLIC_DATASET_RETRY_CACHE_LIFE = {
    stale: 300,
    revalidate: 900,
    expire: 3_600,
};

/** How long a database load may take before the local snapshot serves. */
export const DB_LOAD_TIMEOUT_MS = 10_000;

export type PublicDatasetResult =
    | { origin: "database"; loadedAt: number; dataset: Dataset }
    | { origin: "local"; reason: "not-configured" | "unavailable" | "build" };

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

/**
 * Reads every public table (Neon HTTP: one request each), selecting
 * only the columns in DbRows and filtering soft-deleted rows in
 * SQL. Persons are fetched last, only the ones a public roster
 * entry or a coach assignment references — and not queried at all
 * when there are none, which is the seeded state today.
 */
async function fetchDbRowsOnce(): Promise<DbRows> {
    const db = getDb();
    const [
        governorateRows,
        ageGroupRows,
        clubRows,
        teamRows,
        venueRows,
        competitionRows,
        seasonRows,
        stageRows,
        groupRows,
        participationRows,
        matchRows,
        rosterRows,
        coachRows,
        newsCategoryRows,
        newsRows,
    ] = await Promise.all([
        db
            .select({
                id: governorates.id,
                slug: governorates.slug,
                name: governorates.name,
            })
            .from(governorates)
            .where(isNull(governorates.deletedAt)),
        db.select({ code: ageGroups.code, label: ageGroups.label }).from(ageGroups),
        db
            .select({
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
            })
            .from(clubs)
            .where(isNull(clubs.deletedAt)),
        db
            .select({
                id: teams.id,
                slug: teams.slug,
                name: teams.name,
                nameEn: teams.nameEn,
                shortName: teams.shortName,
                clubId: teams.clubId,
                country: teams.country,
                squadLabel: teams.squadLabel,
                logoUrl: teams.logoUrl,
            })
            .from(teams)
            .where(isNull(teams.deletedAt)),
        db
            .select({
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
            })
            .from(venues)
            .where(isNull(venues.deletedAt)),
        db
            .select({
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
            })
            .from(competitions)
            .where(isNull(competitions.deletedAt)),
        db
            .select({
                id: seasons.id,
                competitionId: seasons.competitionId,
                label: seasons.label,
                startDate: seasons.startDate,
                endDate: seasons.endDate,
                isCurrent: seasons.isCurrent,
            })
            .from(seasons)
            .where(isNull(seasons.deletedAt)),
        db
            .select({
                id: stages.id,
                seasonId: stages.seasonId,
                name: stages.name,
                type: stages.type,
                order: stages.order,
                scoringRules: stages.scoringRules,
                tieBreakers: stages.tieBreakers,
                linkedStageId: stages.linkedStageId,
            })
            .from(stages)
            .where(isNull(stages.deletedAt)),
        db
            .select({
                id: groups.id,
                stageId: groups.stageId,
                name: groups.name,
                order: groups.order,
                zones: groups.zones,
                isProvisional: groups.isProvisional,
                notes: groups.notes,
            })
            .from(groups)
            .where(isNull(groups.deletedAt)),
        db
            .select({
                id: participations.id,
                groupId: participations.groupId,
                teamId: participations.teamId,
            })
            .from(participations)
            .where(isNull(participations.deletedAt)),
        db
            .select({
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
                // sourceName/sourceUrl ARE rendered publicly (match
                // page source link), so they stay selected.
                sourceName: matches.sourceName,
                sourceUrl: matches.sourceUrl,
            })
            .from(matches)
            .where(isNull(matches.deletedAt)),
        db
            .select({
                id: rosterEntries.id,
                seasonId: rosterEntries.seasonId,
                teamId: rosterEntries.teamId,
                personId: rosterEntries.personId,
                jerseyNumber: rosterEntries.jerseyNumber,
                position: rosterEntries.position,
                isPublic: rosterEntries.isPublic,
            })
            .from(rosterEntries)
            .where(
                and(
                    isNull(rosterEntries.deletedAt),
                    // Privacy in SQL: non-public players (many are
                    // minors) are never transferred at all.
                    eq(rosterEntries.isPublic, true),
                ),
            ),
        db
            .select({
                id: coachAssignments.id,
                seasonId: coachAssignments.seasonId,
                teamId: coachAssignments.teamId,
                personId: coachAssignments.personId,
                role: coachAssignments.role,
            })
            .from(coachAssignments)
            .where(isNull(coachAssignments.deletedAt)),
        db
            .select({
                id: newsCategories.id,
                slug: newsCategories.slug,
                name: newsCategories.name,
            })
            .from(newsCategories)
            .where(isNull(newsCategories.deletedAt)),
        db
            .select({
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
            })
            .from(newsArticles)
            .where(isNull(newsArticles.deletedAt)),
    ]);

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

    return {
        governorates: governorateRows,
        ageGroups: ageGroupRows,
        clubs: clubRows,
        teams: teamRows,
        venues: venueRows,
        competitions: competitionRows,
        seasons: seasonRows,
        stages: stageRows,
        groups: groupRows,
        participations: participationRows,
        matches: matchRows,
        persons: personRows,
        rosterEntries: rosterRows,
        coachAssignments: coachRows,
        newsCategories: newsCategoryRows,
        newsArticles: newsRows,
    };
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
};

/**
 * One uncached load attempt. Never throws: every failure mode (no
 * DATABASE_URL, connection error, timeout, empty/unseeded tables,
 * broken rows) resolves to the local snapshot marker.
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
    try {
        const rows = await withTimeout(
            (deps.fetchRows ?? fetchDbRows)(),
            deps.timeoutMs ?? DB_LOAD_TIMEOUT_MS,
        );
        return {
            origin: "database",
            loadedAt: Date.now(),
            dataset: datasetFromDbRows(rows),
        };
    } catch (error) {
        // Name only: messages can embed the connection string/host.
        console.warn(
            "[data] database read failed; serving the local snapshot instead",
            error instanceof Error ? error.name : "UnknownError",
        );
        return { origin: "local", reason: "unavailable" };
    }
}

/**
 * The cached load the public site actually uses. A successful
 * database load revalidates daily (stale content may serve while it
 * refreshes in the background); dashboard mutations clear the entry
 * by tag, so dashboard edits still appear immediately. When the
 * local snapshot is serving instead, the entry retries after
 * 15 minutes — see PUBLIC_DATASET_RETRY_CACHE_LIFE for the
 * recovery-vs-transfer trade-off. The build/not-configured cases
 * use the retry lifetime too: neither touches Neon (build guard /
 * env check), and after a deploy the live database is picked up
 * within ~15 minutes instead of a day.
 *
 * `stale` must stay at 300 (5 minutes): with Cache Components, a
 * shorter stale time excludes this entry from the route's App Shell,
 * so every page — whose header/footer read the store — blocks on
 * uncached data during prerendering (the dev overlay's
 * "Blocking Route" error).
 */
export async function loadPublicDatasetCached(): Promise<PublicDatasetResult> {
    "use cache";
    cacheTag(PUBLIC_DATASET_CACHE_TAG);
    const result = await loadPublicDataset();
    if (result.origin === "database") {
        cacheLife({ ...PUBLIC_DATASET_CACHE_LIFE });
    } else {
        cacheLife({ ...PUBLIC_DATASET_RETRY_CACHE_LIFE });
    }
    return result;
}
