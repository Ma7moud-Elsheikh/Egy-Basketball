// Fan poll «مين هيكسب؟» — real votes only (Stage 3, 2026-12-31).
//
// Votes are cast and counted by the server (/api/poll, poll_votes
// table); this module only remembers THIS device's vote so the UI can
// show «صوتك» and lock the buttons. There is no demo seed anymore:
// when the real counts cannot be fetched, the UI shows no percentages
// at all instead of invented ones presented as fan votes.

export type PollSide = "home" | "away";

export type PollVote = {
    matchId: string;
    side: PollSide;
    votedAt: string;
};

export const POLL_STORAGE_KEY = "egy-basketball:poll-votes:v1";

export type PollPercentages = { home: number; away: number; total: number };

/**
 * Percentages from REAL server counts. Null when there are no counts
 * to show (fetch failed / no votes yet) — the UI must render no
 * percentages then, never a fabricated split.
 */
export function pollPercentages(
    counts: { home: number; away: number } | null,
): PollPercentages | null {
    if (!counts) return null;
    const total = counts.home + counts.away;
    if (total <= 0) return null;
    const home = Math.round((counts.home / total) * 100);
    return { home, away: 100 - home, total };
}

/**
 * Voting is open only while the match is scheduled and has not started.
 * At the exact start time it is already closed.
 */
export function isPollOpen(match: { status: string; startsAt: string }, now: Date): boolean {
    return match.status === "scheduled" && now.getTime() < Date.parse(match.startsAt);
}

function isPollVote(value: unknown): value is PollVote {
    if (typeof value !== "object" || value === null) return false;
    const vote = value as Record<string, unknown>;
    return (
        typeof vote.matchId === "string" &&
        (vote.side === "home" || vote.side === "away") &&
        typeof vote.votedAt === "string"
    );
}

export function parsePollVotes(raw: string | null): PollVote[] {
    if (!raw) return [];
    try {
        const parsed: unknown = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter(isPollVote) : [];
    } catch {
        return [];
    }
}

export function readPollVote(matchId: string): PollSide | null {
    try {
        const votes = parsePollVotes(window.localStorage.getItem(POLL_STORAGE_KEY));
        return votes.find((vote) => vote.matchId === matchId)?.side ?? null;
    } catch {
        return null;
    }
}

/**
 * Records this device's vote. One vote per match, unchangeable: when a vote
 * already exists it is returned unchanged and nothing is written.
 */
export function castPollVote(matchId: string, side: PollSide): PollSide {
    const existing = readPollVote(matchId);
    if (existing) return existing;
    try {
        const votes = parsePollVotes(window.localStorage.getItem(POLL_STORAGE_KEY));
        votes.push({ matchId, side, votedAt: new Date().toISOString() });
        window.localStorage.setItem(POLL_STORAGE_KEY, JSON.stringify(votes));
    } catch {
        // Storage unavailable: the vote shows for this visit only.
    }
    return side;
}
