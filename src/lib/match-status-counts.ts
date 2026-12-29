import type { Match } from "@/types";

/**
 * Dashboard match buckets (review item 3, 2026-12-22): every match lands in
 * exactly one bucket, so the buckets always sum to the total. A scheduled
 * match whose date already passed with no recorded result is "awaiting
 * result", never counted as upcoming or finished.
 */
export type MatchStatusCounts = {
    upcoming: number;
    live: number;
    finished: number;
    awaitingResult: number;
    total: number;
};

export function countMatchStatuses(
    matches: readonly Pick<Match, "status" | "startsAt">[],
    now: Date = new Date(),
): MatchStatusCounts {
    const counts: MatchStatusCounts = {
        upcoming: 0,
        live: 0,
        finished: 0,
        awaitingResult: 0,
        total: matches.length,
    };
    for (const match of matches) {
        if (match.status === "live") counts.live += 1;
        else if (
            match.status === "finished" ||
            match.status === "forfeit" ||
            match.status === "awarded" ||
            match.status === "appeal_pending"
        )
            counts.finished += 1;
        else if (match.status === "scheduled" && Date.parse(match.startsAt) >= now.getTime())
            counts.upcoming += 1;
        else counts.awaitingResult += 1;
    }
    return counts;
}
