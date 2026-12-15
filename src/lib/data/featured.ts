import type { FanPoll, Match } from "@/types";

// Featured match / fan poll helpers. Types and rules only for now:
// the home-page UI arrives in Phase 3.

/**
 * A poll is open from `opensAt` until the match starts. At the exact start
 * time voting is already closed, and a match that is no longer scheduled
 * (live, finished, postponed...) never accepts votes.
 */
export function isFanPollOpen(poll: FanPoll, match: Match, now: Date): boolean {
    if (poll.matchId !== match.id) return false;
    if (match.status !== "scheduled") return false;
    const time = now.getTime();
    return time >= Date.parse(poll.opensAt) && time < Date.parse(match.startsAt);
}
