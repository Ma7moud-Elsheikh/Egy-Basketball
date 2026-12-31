// Dashboard content in Neon: aggregate stats pages, banner overrides,
// weekly attendance, and the fan poll. These used to be localStorage-only
// (2026-12-30 fix). Every read tolerates the tables not existing yet
// (before Mahmoud runs `npm run db:push`) by returning null, so callers
// fall back honestly instead of crashing the site or dashboard.

import { createHash, randomUUID } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { getDb, hasDatabaseUrl } from "@/db/index";
import {
    bannerOverrides,
    fanPolls,
    matches,
    pollVotes,
    statsPagePlayers,
    statsPages,
    statsPageTeams,
    weeklyAttendance,
} from "@/db/schema";
import { seedStatsPages, type StatsPage } from "@/lib/stats-pages";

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
        if (pages.length === 0) return null;
        return pages.map((page) => ({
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
        }));
    } catch (error) {
        logFailure("stats read", error);
        return null;
    }
}

/** Public stats pages: DB when available, published seed otherwise. */
export async function getPublicStatsPages(): Promise<StatsPage[]> {
    "use cache";
    cacheTag(STATS_CACHE_TAG);
    const fromDb = await loadStatsPagesFromDb();
    if (fromDb === null) {
        cacheLife({ ...PUBLIC_CONTENT_RETRY_CACHE_LIFE });
        return seedStatsPages();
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
        db.update(statsPages).set({ deletedAt: now, updatedAt: now }),
        db.update(statsPageTeams).set({ deletedAt: now, updatedAt: now }),
        db.update(statsPagePlayers).set({ deletedAt: now, updatedAt: now }),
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
        };
        ops.push(
            db
                .insert(statsPages)
                .values(pageRow)
                .onConflictDoUpdate({ target: statsPages.id, set: pageRow }),
        );
        page.teams.forEach((team, teamIndex) => {
            const teamRow = {
                id: `${page.id}:${team.id}`,
                pageId: page.id,
                name: team.name,
                sortOrder: teamIndex,
                createdAt: now,
                updatedAt: now,
                deletedAt: null,
            };
            ops.push(
                db
                    .insert(statsPageTeams)
                    .values(teamRow)
                    .onConflictDoUpdate({ target: statsPageTeams.id, set: teamRow }),
            );
            team.players.forEach((player, playerIndex) => {
                const playerRow = {
                    id: `${page.id}:${team.id}:${player.id}`,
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
                };
                ops.push(
                    db.insert(statsPagePlayers).values(playerRow).onConflictDoUpdate({
                        target: statsPagePlayers.id,
                        set: playerRow,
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

export async function getPublicBannerOverrides(): Promise<Record<string, string>> {
    "use cache";
    cacheTag(BANNERS_CACHE_TAG);
    const fromDb = await loadBannerOverridesFromDb();
    if (fromDb === null) {
        cacheLife({ ...PUBLIC_CONTENT_RETRY_CACHE_LIFE });
        return {};
    }
    cacheLife({ ...PUBLIC_CONTENT_CACHE_LIFE });
    return fromDb;
}

export async function saveBannerOverridesToDb(overrides: Record<string, string>): Promise<void> {
    const db = getDb();
    const now = new Date();
    const ops: unknown[] = [db.update(bannerOverrides).set({ deletedAt: now, updatedAt: now })];
    for (const [key, imageUrl] of Object.entries(overrides)) {
        if (!imageUrl) continue;
        const row = { key, imageUrl, createdAt: now, updatedAt: now, deletedAt: null };
        ops.push(
            db
                .insert(bannerOverrides)
                .values(row)
                .onConflictDoUpdate({ target: bannerOverrides.key, set: row }),
        );
    }
    await db.batch(ops as never);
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
    const ops: unknown[] = [db.update(weeklyAttendance).set({ deletedAt: now, updatedAt: now })];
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
        };
        ops.push(
            db
                .insert(weeklyAttendance)
                .values(row)
                .onConflictDoUpdate({ target: weeklyAttendance.id, set: row }),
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
        const now = new Date();
        await db
            .insert(fanPolls)
            .values({
                id: pollId,
                matchId,
                question: "مين هيكسب؟",
                opensAt: now,
                homeVotes: 0,
                awayVotes: 0,
                createdAt: now,
                updatedAt: now,
                deletedAt: null,
            })
            .onConflictDoNothing();
        const inserted = await db
            .insert(pollVotes)
            .values({ id: randomUUID(), pollId, side, voterHash: hash })
            .onConflictDoNothing()
            .returning({ id: pollVotes.id });
        const alreadyVoted = inserted.length === 0;
        if (!alreadyVoted) {
            await db
                .update(fanPolls)
                .set(
                    side === "home"
                        ? { homeVotes: sql`${fanPolls.homeVotes} + 1`, updatedAt: now }
                        : { awayVotes: sql`${fanPolls.awayVotes} + 1`, updatedAt: now },
                )
                .where(eq(fanPolls.id, pollId));
        }
        const counts = await getPollCounts(matchId);
        return { ok: true, counts: counts ?? { home: 0, away: 0, total: 0 }, alreadyVoted };
    } catch (error) {
        logFailure("poll vote", error);
        return { ok: false, error: "تعذّر تسجيل الصوت. حاول مرة أخرى.", status: 502 };
    }
}
