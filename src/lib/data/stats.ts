import type { FormResult, HeadToHead, ID, Match, ResultStreak, TeamStats } from "@/types";
import { getStore } from "./store";

// Derived statistics (Phase 3 persuasion features). Every number here is
// computed from counted results already in the dataset
// (finished / forfeit / awarded). Appeal-pending results are excluded, and
// nothing is estimated or invented: a team with no counted games gets zeros
// and null averages, and the UI hides the section instead of faking numbers.

const COUNTED_STATUSES: ReadonlySet<Match["status"]> = new Set([
    "finished",
    "forfeit",
    "awarded",
]);

function isCounted(match: Match): boolean {
    return (
        COUNTED_STATUSES.has(match.status) &&
        match.homeScore !== null &&
        match.awayScore !== null
    );
}

/** Result of a counted match from one team's point of view. */
export function outcomeFor(match: Match, teamId: ID): FormResult {
    const isHome = match.homeTeamId === teamId;
    const own = (isHome ? match.homeScore : match.awayScore) ?? 0;
    const other = (isHome ? match.awayScore : match.homeScore) ?? 0;
    return own > other ? "win" : "loss";
}

/** Last five results (oldest first) from a chronological result list. */
export function lastFive(results: readonly FormResult[]): FormResult[] {
    return results.slice(-5);
}

/** Current run of identical results at the end of a chronological list. */
export function currentStreak(results: readonly FormResult[]): ResultStreak | null {
    if (results.length === 0) return null;
    const type = results[results.length - 1];
    let count = 0;
    for (let i = results.length - 1; i >= 0 && results[i] === type; i -= 1) count += 1;
    return { type, count };
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Season-to-date style statistics of one team across every competition. */
export async function getTeamStats(teamId: ID): Promise<TeamStats> {
    const { buildMatchView, loadMatches } = await getStore();
    const matches = (await loadMatches())
        .filter(
            (match) =>
                isCounted(match) &&
                (match.homeTeamId === teamId || match.awayTeamId === teamId),
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

    const stats: TeamStats = {
        teamId,
        played: 0,
        won: 0,
        lost: 0,
        winPercentage: null,
        scored: 0,
        conceded: 0,
        scoreDiff: 0,
        averageScored: null,
        averageConceded: null,
        home: { played: 0, won: 0, lost: 0 },
        away: { played: 0, won: 0, lost: 0 },
        form: [],
        streak: null,
        biggestWin: null,
    };

    const results: FormResult[] = [];
    let biggestMargin = 0;
    let biggestMatch: Match | null = null;

    for (const match of matches) {
        const isHome = match.homeTeamId === teamId;
        const own = (isHome ? match.homeScore : match.awayScore) ?? 0;
        const other = (isHome ? match.awayScore : match.homeScore) ?? 0;
        const outcome = outcomeFor(match, teamId);
        results.push(outcome);

        stats.played += 1;
        stats.scored += own;
        stats.conceded += other;
        const split = isHome ? stats.home : stats.away;
        split.played += 1;
        if (outcome === "win") {
            stats.won += 1;
            split.won += 1;
            if (own - other > biggestMargin) {
                biggestMargin = own - other;
                biggestMatch = match;
            }
        } else {
            stats.lost += 1;
            split.lost += 1;
        }
    }

    if (stats.played > 0) {
        stats.winPercentage = round1((stats.won / stats.played) * 100);
        stats.averageScored = round1(stats.scored / stats.played);
        stats.averageConceded = round1(stats.conceded / stats.played);
    }
    stats.scoreDiff = stats.scored - stats.conceded;
    stats.form = lastFive(results);
    stats.streak = currentStreak(results);
    stats.biggestWin = biggestMatch
        ? { margin: biggestMargin, match: buildMatchView(biggestMatch) }
        : null;

    return stats;
}

/**
 * Head-to-head between two teams from counted results. `meetings` holds the
 * most recent ones first; wins/points cover every counted meeting.
 */
export async function getHeadToHead(
    teamAId: ID,
    teamBId: ID,
    limit = 5,
): Promise<HeadToHead> {
    const { buildMatchView, loadMatches } = await getStore();
    const meetings = (await loadMatches())
        .filter(
            (match) =>
                isCounted(match) &&
                ((match.homeTeamId === teamAId && match.awayTeamId === teamBId) ||
                    (match.homeTeamId === teamBId && match.awayTeamId === teamAId)),
        )
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt));

    const summary: HeadToHead = {
        teamAId,
        teamBId,
        played: meetings.length,
        teamAWins: 0,
        teamBWins: 0,
        teamAPoints: 0,
        teamBPoints: 0,
        meetings: meetings.slice(0, limit).map(buildMatchView),
    };

    for (const match of meetings) {
        const aIsHome = match.homeTeamId === teamAId;
        summary.teamAPoints += (aIsHome ? match.homeScore : match.awayScore) ?? 0;
        summary.teamBPoints += (aIsHome ? match.awayScore : match.homeScore) ?? 0;
        if (outcomeFor(match, teamAId) === "win") summary.teamAWins += 1;
        else summary.teamBWins += 1;
    }

    return summary;
}
