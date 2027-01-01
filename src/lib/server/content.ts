// Dashboard content in Neon: aggregate stats pages, banner overrides,
// weekly attendance, and the fan poll. These used to be localStorage-only
// (2026-12-30 fix). Reads tolerate the tables not existing yet (before
// `npm run db:migrate`) by returning null. For stats pages the public
// fallback is NEVER the seed once a database is configured: deleting a
// page (minors' names) must stay deleted, including during DB outages.

import { createHash, randomUUID } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { getDb, hasDatabaseUrl } from "@/db/index";
import {
    bannerOverrides,
    contentRevisions,
    fanPolls,
    matches,
    statsPagePlayers,
    statsPages,
    statsPageTeams,
    weeklyAttendance,
} from "@/db/schema";
import {
    normalizeStatsPages,
    seedStatsPages,
    statsPlayerRowId,
    statsTeamRowId,
    type StatsPage,
} from "@/lib/stats-pages";

export const STATS_CACHE_TAG = "public-stats";
export const BANNERS_CACHE_TAG = "public-banners";

/**
 * Public content cache lifetimes. Success revalidates daily:
 * dashboard saves invalidate the tag with { expire: 0 }, so edits
 * appear immediately and the daily revalidation is only a backstop
 * for changes made outside the dashboard — while keeping Neon
 * transfer inside the free allowance. When the database read fails
 * (or the tables do not exist yet), the fallback retries after
 * 15 minutes, not 30 seconds: faster recovery is not worth
 * re-querying Neon up to 2,880 times a day while visitors see the
 * same fallback either way, and a dashboard save after recovery
 * invalidates the tag and forces an immediate reload regardless.
 */
export const PUBLIC_CONTENT_CACHE_LIFE = {
    stale: 300,
    revalidate: 86_400,
    expire: 604_800,
};
export const PUBLIC_CONTENT_RETRY_CACHE_LIFE = {
    stale: 300,
    revalidate: 900,
    expire: 3_600,
};
/**
 * Banner reads are one tiny table, and an empty/failure answer cached
 * as truth is exactly what made saved banners vanish publicly
 * (2027-01-01 round 3: API returned {} while the dashboard showed the
 * banners saved). Degraded banner results retry within a minute.
 */
export const BANNERS_UNAVAILABLE_CACHE_LIFE = {
    stale: 300,
    revalidate: 60,
    expire: 300,
};

export type AttendanceEntry = {
    id: string;
    place: string;
    day: string;
    date: string;
    coming: number;
    notComing: number;
};

function dbReady(): boolean {
    return hasDatabaseUrl() && process.env.NEXT_PHASE !== "phase-production-build";
}

function logFailure(scope: string, error: unknown): void {
    console.warn(`[content] ${scope} failed`, error instanceof Error ? error.name : "UnknownError");
}

// ---------------------------------------------------------------------------
// Stats pages
// ---------------------------------------------------------------------------

/** All non-deleted stats pages from DB, or null when unavailable/absent. */
export async function loadStatsPagesFromDb(): Promise<StatsPage[] | null> {
    if (!dbReady()) return null;
    try {
        const db = getDb();
        // Only the columns mapped below — no audit timestamps or
        // other bookkeeping is transferred. sortOrder is ordered
        // by but not selected; nothing reads its value.
        const [pages, teams, players] = await Promise.all([
            db
                .select({
                    id: statsPages.id,
                    slug: statsPages.slug,
                    title: statsPages.title,
                    competition: statsPages.competition,
                    season: statsPages.season,
                    source: statsPages.source,
                    updatedLabel: statsPages.updatedLabel,
                })
                .from(statsPages)
                .where(isNull(statsPages.deletedAt)),
            db
                .select({
                    id: statsPageTeams.id,
                    pageId: statsPageTeams.pageId,
                    name: statsPageTeams.name,
                })
                .from(statsPageTeams)
                .where(isNull(statsPageTeams.deletedAt))
                .orderBy(asc(statsPageTeams.sortOrder)),
            db
                .select({
                    id: statsPagePlayers.id,
                    teamId: statsPagePlayers.teamId,
                    name: statsPagePlayers.name,
                    jersey: statsPagePlayers.jersey,
                    played: statsPagePlayers.played,
                    minutes: statsPagePlayers.minutes,
                    points: statsPagePlayers.points,
                    rebounds: statsPagePlayers.rebounds,
                    assists: statsPagePlayers.assists,
                    steals: statsPagePlayers.steals,
                    blocks: statsPagePlayers.blocks,
                    shooting: statsPagePlayers.shooting,
                    efficiency: statsPagePlayers.efficiency,
                })
                .from(statsPagePlayers)
                .where(isNull(statsPagePlayers.deletedAt))
                .orderBy(asc(statsPagePlayers.sortOrder)),
        ]);
        // Empty is a real answer (everything deleted / nothing
        // published yet), not a failure: return [] so no caller
        // resurrects seed content over a deletion. Team/player ids
        // are normalized to their bare form: stored row ids are
        // composite ("<page>:<team>:<player>") and handing them back
        // raw made every save compose them again until validation
        // refused all saves (see normalizeStatsId).
        return normalizeStatsPages(
            pages.map((page) => ({
            id: page.id,
            slug: page.slug,
            title: page.title,
            competition: page.competition,
            season: page.season,
            source: page.source,
            updatedAt: page.updatedLabel,
            teams: teams
                .filter((team) => team.pageId === page.id)
                .map((team) => ({
                    id: team.id,
                    name: team.name,
                    players: players
                        .filter((player) => player.teamId === team.id)
                        .map((player) => ({
                            id: player.id,
                            name: player.name,
                            jersey: player.jersey,
                            played: player.played,
                            minutes: player.minutes,
                            points: player.points,
                            rebounds: player.rebounds,
                            assists: player.assists,
                            steals: player.steals,
                            blocks: player.blocks,
                            shooting: player.shooting,
                            efficiency: player.efficiency,
                        })),
                })),
            })),
        );
    } catch (error) {
        logFailure("stats read", error);
        return null;
    }
}

/**
 * Public stats pages. With a database configured the DB is the only
 * source: an empty/deleted set stays empty and an outage shows empty
 * (retry cache), never the seed — a deleted U14 page must not come
 * back. The seed is only for the no-database local demo.
 */
export async function getPublicStatsPages(): Promise<StatsPage[]> {
    "use cache";
    cacheTag(STATS_CACHE_TAG);
    if (!hasDatabaseUrl()) {
        cacheLife({ ...PUBLIC_CONTENT_RETRY_CACHE_LIFE });
        return seedStatsPages();
    }
    const fromDb = await loadStatsPagesFromDb();
    if (fromDb === null) {
        cacheLife({ ...PUBLIC_CONTENT_RETRY_CACHE_LIFE });
        return [];
    }
    cacheLife({ ...PUBLIC_CONTENT_CACHE_LIFE });
    return fromDb;
}

/** Replace all stats pages atomically (dashboard save). */
export async function saveStatsPagesToDb(pages: StatsPage[]): Promise<void> {
    const db = getDb();
    const now = new Date();
    const ops: unknown[] = [];
    // Soft-delete everything, then upsert the submitted set (resurrects).
    ops.push(
        db
            .update(statsPages)
            .set({ deletedAt: now, updatedAt: now, version: sql`${statsPages.version} + 1` }),
        db
            .update(statsPageTeams)
            .set({ deletedAt: now, updatedAt: now, version: sql`${statsPageTeams.version} + 1` }),
        db.update(statsPagePlayers).set({
            deletedAt: now,
            updatedAt: now,
            version: sql`${statsPagePlayers.version} + 1`,
        }),
    );
    for (const page of pages) {
        const pageRow = {
            id: page.id,
            slug: page.slug,
            title: page.title,
            competition: page.competition ?? "",
            season: page.season ?? "",
            source: page.source ?? "",
            updatedLabel: page.updatedAt ?? "",
            published: true,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            version: 1,
        };
        ops.push(
            db
                .insert(statsPages)
                .values(pageRow)
                .onConflictDoUpdate({
                    target: statsPages.id,
                    set: { ...pageRow, version: sql`${statsPages.version} + 1` },
                }),
        );
        page.teams.forEach((team, teamIndex) => {
            const teamRow = {
                id: statsTeamRowId(page.id, team.id),
                pageId: page.id,
                name: team.name,
                sortOrder: teamIndex,
                createdAt: now,
                updatedAt: now,
                deletedAt: null,
                version: 1,
            };
            ops.push(
                db
                    .insert(statsPageTeams)
                    .values(teamRow)
                    .onConflictDoUpdate({
                        target: statsPageTeams.id,
                        set: { ...teamRow, version: sql`${statsPageTeams.version} + 1` },
                    }),
            );
            team.players.forEach((player, playerIndex) => {
                const playerRow = {
                    id: statsPlayerRowId(page.id, team.id, player.id),
                    teamId: teamRow.id,
                    name: player.name,
                    jersey: player.jersey ?? "",
                    played: player.played ?? 0,
                    minutes: player.minutes ?? "",
                    points: player.points ?? 0,
                    rebounds: player.rebounds ?? 0,
                    assists: player.assists ?? 0,
                    steals: player.steals ?? 0,
                    blocks: player.blocks ?? 0,
                    shooting: player.shooting ?? "",
                    efficiency: player.efficiency ?? 0,
                    sortOrder: playerIndex,
                    createdAt: now,
                    updatedAt: now,
                    deletedAt: null,
                    version: 1,
                };
                ops.push(
                    db
                        .insert(statsPagePlayers)
                        .values(playerRow)
                        .onConflictDoUpdate({
                            target: statsPagePlayers.id,
                            set: { ...playerRow, version: sql`${statsPagePlayers.version} + 1` },
                        }),
                );
            });
        });
    }
    await db.batch(ops as never);
}

// ---------------------------------------------------------------------------
// Banner overrides
// ---------------------------------------------------------------------------

export async function loadBannerOverridesFromDb(): Promise<Record<string, string> | null> {
    if (!dbReady()) return null;
    try {
        const rows = await getDb()
            .select({
                key: bannerOverrides.key,
                imageUrl: bannerOverrides.imageUrl,
            })
            .from(bannerOverrides)
            .where(isNull(bannerOverrides.deletedAt));
        return Object.fromEntries(rows.map((row) => [row.key, row.imageUrl]));
    } catch (error) {
        logFailure("banners read", error);
        return null;
    }
}

/** Last successful banner read in this process (failure fallback). */
let lastGoodBannerOverrides: Record<string, string> | null = null;

/**
 * Resolve a banner read for public serving. Pure: unit-tested.
 * A failed read (null) serves the last good overrides when this
 * process has them and is always degraded (short cache life) — a
 * failure is never cached as "no banners". A successful EMPTY read
 * is also short-lived: it may predate the first banner save whose
 * tag invalidation was missed, and re-checking one tiny table each
 * minute costs almost no Neon transfer.
 */
export function resolveBannerOverrides(
    fromDb: Record<string, string> | null,
    lastGood: Record<string, string> | null,
): { overrides: Record<string, string>; degraded: boolean } {
    if (fromDb === null) {
        return { overrides: lastGood ?? {}, degraded: true };
    }
    return { overrides: fromDb, degraded: Object.keys(fromDb).length === 0 };
}

export async function getPublicBannerOverrides(): Promise<Record<string, string>> {
    "use cache";
    cacheTag(BANNERS_CACHE_TAG);
    const fromDb = await loadBannerOverridesFromDb();
    if (fromDb !== null) lastGoodBannerOverrides = fromDb;
    const { overrides, degraded } = resolveBannerOverrides(
        fromDb,
        lastGoodBannerOverrides,
    );
    cacheLife({
        ...(degraded ? BANNERS_UNAVAILABLE_CACHE_LIFE : PUBLIC_CONTENT_CACHE_LIFE),
    });
    return overrides;
}

export async function saveBannerOverridesToDb(overrides: Record<string, string>): Promise<void> {
    const db = getDb();
    const now = new Date();
    const ops: unknown[] = [
        db
            .update(bannerOverrides)
            .set({ deletedAt: now, updatedAt: now, version: sql`${bannerOverrides.version} + 1` }),
    ];
    for (const [key, imageUrl] of Object.entries(overrides)) {
        if (!imageUrl) continue;
        const row = { key, imageUrl, createdAt: now, updatedAt: now, deletedAt: null, version: 1 };
        ops.push(
            db
                .insert(bannerOverrides)
                .values(row)
                .onConflictDoUpdate({
                    target: bannerOverrides.key,
                    set: { ...row, version: sql`${bannerOverrides.version} + 1` },
                }),
        );
    }
    await db.batch(ops as never);
    lastGoodBannerOverrides = Object.fromEntries(
        Object.entries(overrides).filter(([, imageUrl]) => Boolean(imageUrl)),
    );
}

// ---------------------------------------------------------------------------
// Weekly attendance
// ---------------------------------------------------------------------------

export async function loadAttendanceFromDb(): Promise<AttendanceEntry[] | null> {
    if (!dbReady()) return null;
    try {
        const rows = await getDb()
            .select({
                id: weeklyAttendance.id,
                place: weeklyAttendance.place,
                dayLabel: weeklyAttendance.dayLabel,
                dateLabel: weeklyAttendance.dateLabel,
                coming: weeklyAttendance.coming,
                notComing: weeklyAttendance.notComing,
            })
            .from(weeklyAttendance)
            .where(isNull(weeklyAttendance.deletedAt));
        return rows.map((row) => ({
            id: row.id,
            place: row.place,
            day: row.dayLabel,
            date: row.dateLabel,
            coming: row.coming,
            notComing: row.notComing,
        }));
    } catch (error) {
        logFailure("attendance read", error);
        return null;
    }
}

export async function saveAttendanceToDb(entries: AttendanceEntry[]): Promise<void> {
    const db = getDb();
    const now = new Date();
    const ops: unknown[] = [
        db
            .update(weeklyAttendance)
            .set({ deletedAt: now, updatedAt: now, version: sql`${weeklyAttendance.version} + 1` }),
    ];
    for (const entry of entries) {
        const row = {
            id: entry.id,
            place: entry.place,
            dayLabel: entry.day ?? "",
            dateLabel: entry.date ?? "",
            coming: entry.coming ?? 0,
            notComing: entry.notComing ?? 0,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            version: 1,
        };
        ops.push(
            db
                .insert(weeklyAttendance)
                .values(row)
                .onConflictDoUpdate({
                    target: weeklyAttendance.id,
                    set: { ...row, version: sql`${weeklyAttendance.version} + 1` },
                }),
        );
    }
    await db.batch(ops as never);
}

// ---------------------------------------------------------------------------
// Fan poll
// ---------------------------------------------------------------------------

export type PollCounts = { home: number; away: number; total: number };

export function pollIdForMatch(matchId: string): string {
    return `poll-${matchId}`;
}

export async function getPollCounts(matchId: string): Promise<PollCounts | null> {
    if (!dbReady()) return null;
    try {
        const [row] = await getDb()
            .select({ home: fanPolls.homeVotes, away: fanPolls.awayVotes })
            .from(fanPolls)
            .where(and(eq(fanPolls.matchId, matchId), isNull(fanPolls.deletedAt)))
            .limit(1);
        if (!row) return { home: 0, away: 0, total: 0 };
        return { home: row.home, away: row.away, total: row.home + row.away };
    } catch (error) {
        logFailure("poll read", error);
        return null;
    }
}

export function voterHash(ip: string, userAgent: string): string {
    const salt =
        process.env.POLL_VOTE_SALT ?? process.env.ADMIN_SESSION_SECRET ?? "egy-basketball-poll";
    return createHash("sha256").update(`${salt}|${ip}|${userAgent}`).digest("hex");
}

export type CastVoteResult =
    | { ok: true; counts: PollCounts; alreadyVoted: boolean }
    | { ok: false; error: string; status: number };

/** Cast one vote. Repeat votes from the same voter are ignored, not errors. */
export async function castVote(
    matchId: string,
    side: "home" | "away",
    hash: string,
): Promise<CastVoteResult> {
    if (!dbReady()) {
        return { ok: false, error: "التصويت غير متاح حاليًا.", status: 503 };
    }
    const db = getDb();
    try {
        const [match] = await db
            .select({ id: matches.id, status: matches.status, startsAt: matches.startsAt })
            .from(matches)
            .where(and(eq(matches.id, matchId), isNull(matches.deletedAt)))
            .limit(1);
        if (!match) return { ok: false, error: "المباراة غير موجودة.", status: 404 };
        if (match.status !== "scheduled" || Date.now() >= match.startsAt.getTime()) {
            return { ok: false, error: "التصويت مقفول — بيقفل لحظة بداية المباراة.", status: 422 };
        }
        const pollId = pollIdForMatch(matchId);
        // Atomic vote (Stage 4): poll creation, the vote row and the
        // counter increment are ONE statement. The old three-statement
        // version could drift (vote stored, counter not incremented)
        // if the process died between statements, and concurrent
        // first-votes raced poll creation. ON CONFLICT DO NOTHING on
        // the (poll_id, voter_hash) unique index makes a repeat vote
        // a no-op whose counter update adds 0.
        const result = (await db.execute(sql`
            WITH poll AS (
                INSERT INTO fan_polls (id, match_id, question, opens_at, home_votes, away_votes, created_at, updated_at, deleted_at)
                VALUES (${pollId}, ${matchId}, 'مين هيكسب؟', now(), 0, 0, now(), now(), NULL)
                ON CONFLICT DO NOTHING
                RETURNING id
            ),
            vote AS (
                INSERT INTO poll_votes (id, poll_id, side, voter_hash)
                VALUES (${randomUUID()}, ${pollId}, ${side}, ${hash})
                ON CONFLICT (poll_id, voter_hash) DO NOTHING
                RETURNING id
            ),
            counted AS (
                UPDATE fan_polls
                SET home_votes = home_votes + CASE WHEN ${side} = 'home' AND EXISTS (SELECT 1 FROM vote) THEN 1 ELSE 0 END,
                    away_votes = away_votes + CASE WHEN ${side} = 'away' AND EXISTS (SELECT 1 FROM vote) THEN 1 ELSE 0 END,
                    updated_at = now()
                WHERE id = ${pollId}
                RETURNING home_votes, away_votes
            )
            SELECT
                (SELECT count(*) FROM vote) AS inserted,
                (SELECT home_votes FROM counted) AS home,
                (SELECT away_votes FROM counted) AS away
        `)) as unknown as {
            rows: { inserted: number | string; home: number | null; away: number | null }[];
        };
        const row = result.rows[0];
        const home = Number(row?.home ?? 0);
        const away = Number(row?.away ?? 0);
        return {
            ok: true,
            counts: { home, away, total: home + away },
            alreadyVoted: Number(row?.inserted ?? 0) === 0,
        };
    } catch (error) {
        logFailure("poll vote", error);
        return { ok: false, error: "تعذّر تسجيل الصوت. حاول مرة أخرى.", status: 502 };
    }
}

// ---------------------------------------------------------------------------
// Whole-collection optimistic lock (Stage 3, 2026-12-31)
// Stats/banners/attendance saves replace the whole set, so the lock is
// a per-kind revision counter: the dashboard presents the revision it
// read, and the conditional bump below is the atomic gate — only one
// of two racing tabs can move revision N to N+1, the other is refused
// with 409 instead of wiping the winner's edits. A missing table
// (migration not run yet) reports null and the route keeps the old
// unlocked behaviour only until `npm run db:migrate` runs; the
// dashboard banner already tells the admin to run it.
// ---------------------------------------------------------------------------

export type ContentKind = "stats" | "banners" | "attendance";

export async function loadContentRevisions(): Promise<Record<ContentKind, number> | null> {
    if (!dbReady()) return null;
    try {
        const rows = await getDb()
            .select({ kind: contentRevisions.kind, version: contentRevisions.version })
            .from(contentRevisions);
        const revisions: Record<ContentKind, number> = { stats: 1, banners: 1, attendance: 1 };
        for (const row of rows) {
            if (row.kind === "stats" || row.kind === "banners" || row.kind === "attendance") {
                revisions[row.kind] = row.version;
            }
        }
        return revisions;
    } catch (error) {
        logFailure("content revisions read", error);
        return null;
    }
}

export type ClaimRevisionResult =
    { ok: true; revision: number } | { ok: false; reason: "stale" | "unavailable" };

/**
 * Atomically claims the next revision for `kind`. `expected` is the
 * revision the caller read; the first save ever (no row yet) claims
 * revision 2 from the implicit starting revision 1.
 */
export async function claimContentRevision(
    kind: ContentKind,
    expected: number,
): Promise<ClaimRevisionResult> {
    const db = getDb();
    const now = new Date();
    try {
        if (expected <= 1) {
            const inserted = await db
                .insert(contentRevisions)
                .values({ kind, version: 2, updatedAt: now })
                .onConflictDoNothing()
                .returning({ version: contentRevisions.version });
            if (inserted.length > 0) return { ok: true, revision: 2 };
            // Row exists: fall through to the conditional update, which
            // only succeeds if it is still at revision 1.
        }
        const updated = await db
            .update(contentRevisions)
            .set({ version: expected + 1, updatedAt: now })
            .where(and(eq(contentRevisions.kind, kind), eq(contentRevisions.version, expected)))
            .returning({ version: contentRevisions.version });
        if (updated.length === 0) return { ok: false, reason: "stale" };
        return { ok: true, revision: expected + 1 };
    } catch (error) {
        logFailure("content revision claim", error);
        return { ok: false, reason: "unavailable" };
    }
}
