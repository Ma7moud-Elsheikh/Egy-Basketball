// Public-site dataset source: Neon Postgres when DATABASE_URL is
// configured, the local imported snapshot otherwise — and also when
// the database is unreachable, unseeded, or too slow, so a database
// problem can never take the build, a preview, or the live site down.
// The fallback is the WHOLE local dataset, never a mix of the two.
//
// Caching (Next 16 Cache Components, enabled in next.config.ts): the
// loaded dataset is a 'use cache' entry revalidated every 60 seconds,
// so prerendered pages pick up database changes within about a minute
// without a rebuild, and a failed load is retried on the next
// revalidation instead of on every request. The dashboard can force
// an immediate refresh after a mutation with
// revalidateTag(PUBLIC_DATASET_CACHE_TAG).
//
// DATABASE_URL comes from the environment only (see src/db/index.ts);
// it is never logged, and neither are raw database error messages,
// which can embed connection details.
//
// INTERNAL: only files inside src/lib/data may import this module.

import { cacheLife, cacheTag } from "next/cache";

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

/** How long a database load may take before the local snapshot serves. */
export const DB_LOAD_TIMEOUT_MS = 4_000;

export type PublicDatasetResult =
    | { origin: "database"; loadedAt: number; dataset: Dataset }
    | { origin: "local"; reason: "not-configured" | "unavailable" | "build" };

/**
 * True while `next build` is prerendering. The build must never wait
 * on the database: hundreds of pages each triggering a full-table
 * load (16 parallel queries, multi-MB result) across build workers
 * can stall a deploy for tens of minutes. Pages prerender from the
 * local snapshot; the first runtime revalidation after deploy reads
 * the live database, so published edits still appear within ~1 min.
 */
export function isBuildPhase(
    env: Record<string, string | undefined> = process.env,
): boolean {
    return env.NEXT_PHASE === "phase-production-build";
}

/** Reads every public table in parallel (Neon HTTP: one request each). */
export async function fetchDbRows(): Promise<DbRows> {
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
        personRows,
        rosterRows,
        coachRows,
        newsCategoryRows,
        newsRows,
    ] = await Promise.all([
        db.select().from(governorates),
        db.select().from(ageGroups),
        db.select().from(clubs),
        db.select().from(teams),
        db.select().from(venues),
        db.select().from(competitions),
        db.select().from(seasons),
        db.select().from(stages),
        db.select().from(groups),
        db.select().from(participations),
        db.select().from(matches),
        db.select().from(persons),
        db.select().from(rosterEntries),
        db.select().from(coachAssignments),
        db.select().from(newsCategories),
        db.select().from(newsArticles),
    ]);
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
 * The cached load the public site actually uses. Revalidates every
 * 60 seconds (stale content may serve while it refreshes in the
 * background); see the header comment.
 *
 * `stale` must stay at 300 (5 minutes): with Cache Components, a
 * shorter stale time excludes this entry from the route's App Shell,
 * so every page — whose header/footer read the store — blocks on
 * uncached data during prerendering (the dev overlay's
 * "Blocking Route" error). Server revalidation is still 60 seconds,
 * and dashboard mutations clear the client cache via the tag, so
 * edits still appear within about a minute.
 */
export async function loadPublicDatasetCached(): Promise<PublicDatasetResult> {
    "use cache";
    cacheLife({ stale: 300, revalidate: 3600, expire: 7200 });
    cacheTag(PUBLIC_DATASET_CACHE_TAG);
    return loadPublicDataset();
}
