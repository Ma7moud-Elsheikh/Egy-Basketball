// Keeping the dashboard's derived counts honest after a save in the
// same tab. The lite seed brings server COUNT(*)s (match status
// buckets, news-per-category), and the provider already adjusted the
// per-collection totals on create/delete — but the derived buckets
// stayed at their seed values until a reload, so the overview and
// the news screen disagreed with the lists the admin had just edited
// (2027-01-01 QA: tab counts lagging additions). These pure helpers
// apply one entity's before/after delta; a reload re-syncs from the
// server regardless (audit-probe freshness in db-repository.ts).

import { countMatchStatuses } from "@/lib/match-status-counts";
import type { Match } from "@/types";

export type MatchLike = Pick<Match, "status" | "startsAt">;

/**
 * Match status buckets after one create (old = null), update, or
 * delete (new = null). Counts never go negative: a bucket the seed
 * did not know about floors at zero instead of corrupting the total.
 */
export function adjustMatchStatusCounts(
    counts: Record<string, number>,
    oldMatch: MatchLike | null,
    newMatch: MatchLike | null,
    now: Date = new Date(),
): Record<string, number> {
    if (Object.keys(counts).length === 0) return counts;
    const next = { ...counts };
    const apply = (match: MatchLike | null, sign: 1 | -1) => {
        if (!match) return;
        const bucket = countMatchStatuses([match], now);
        for (const key of ["live", "upcoming", "finished", "awaitingResult", "total"] as const) {
            if (bucket[key] > 0) {
                next[key] = Math.max(0, (next[key] ?? 0) + sign * bucket[key]);
            }
        }
    };
    apply(oldMatch, -1);
    apply(newMatch, 1);
    return next;
}

/** News-per-category counts after one create, update, or delete. */
export function adjustNewsCategoryCounts(
    counts: Record<string, number>,
    oldCategoryId: string | null,
    newCategoryId: string | null,
): Record<string, number> {
    if (oldCategoryId === newCategoryId) return counts;
    const next = { ...counts };
    if (oldCategoryId) {
        next[oldCategoryId] = Math.max(0, (next[oldCategoryId] ?? 0) - 1);
    }
    if (newCategoryId) {
        next[newCategoryId] = (next[newCategoryId] ?? 0) + 1;
    }
    return next;
}

/**
 * Tab label count for a fully-loaded reference collection: never lag
 * the rows already in hand. The server COUNT(*) and the loaded list
 * can disagree transiently (a save in another tab, a stale lite
 * seed); the label must at least cover every row the admin can see
 * and search in this tab (2027-01-01 round 4: teams tab stayed at
 * 2,214 after an addition the tab search already found).
 */
export function tabCount(serverCount: number | undefined, loadedRows: number): number {
    return Math.max(serverCount ?? 0, loadedRows);
}
