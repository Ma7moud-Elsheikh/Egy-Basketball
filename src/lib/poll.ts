// Fan poll «مين هيكسب؟» — LOCAL DEMO ONLY (Phase 3).
//
// There is no backend yet (that is Phase 4, the client dashboard), so this
// poll cannot collect a real collective vote. It stores exactly one vote
// per device in localStorage, the vote cannot be changed, and voting closes
// the moment the match starts — the same rules as the client's own poll.
// Percentages shown after voting are computed from a clearly-labelled demo
// seed plus this device's vote; the UI must say it is a local demo and must
// never present the numbers as real fan votes.

export type PollSide = "home" | "away";

export type PollVote = {
    matchId: string;
    side: PollSide;
    votedAt: string;
};

export const POLL_STORAGE_KEY = "egy-basketball:poll-votes:v1";

/**
 * Demo seed counts, derived deterministically from the match id so every
 * device shows the same starting percentages. These are NOT real votes.
 */
export function demoSeedVotes(matchId: string): { home: number; away: number } {
    let hash = 0;
    for (let i = 0; i < matchId.length; i += 1) {
        hash = (hash * 31 + matchId.charCodeAt(i)) >>> 0;
    }
    const home = 40 + (hash % 160);
    const away = 40 + ((hash >> 8) % 160);
    return { home, away };
}

export type PollPercentages = {
    home: number;
    away: number;
    /** Demo seed + this device's vote. Labelled as demo in the UI. */
    total: number;
};

/** Percentages including this device's vote (when cast). Always sums to 100. */
export function pollPercentages(
    matchId: string,
    myVote: PollSide | null,
): PollPercentages {
    const seed = demoSeedVotes(matchId);
    const home = seed.home + (myVote === "home" ? 1 : 0);
    const away = seed.away + (myVote === "away" ? 1 : 0);
    const total = home + away;
    const homePercent = Math.round((home / total) * 100);
    return { home: homePercent, away: 100 - homePercent, total };
}

/**
 * Voting is open only while the match is scheduled and has not started.
 * At the exact start time it is already closed.
 */
export function isPollOpen(
    match: { status: string; startsAt: string },
    now: Date,
): boolean {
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
