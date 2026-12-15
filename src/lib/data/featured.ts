import type {
    CompetitionDetails,
    CompetitionView,
    FanPoll,
    ID,
    Match,
} from "@/types";
import { getCompetitionDetails } from "./competitions";
import { compareNames } from "./query";
import {
    buildCompetitionView,
    competitions,
    groupContextById,
    loadMatches,
    participationsByGroupId,
} from "./store";

// Featured match / fan poll helpers, plus the home-page competition picks.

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

// ---------------------------------------------------------------------------
// Home-page competitions
// ---------------------------------------------------------------------------

const COUNTED_STATUSES: ReadonlySet<Match["status"]> = new Set([
    "finished",
    "forfeit",
    "awarded",
]);

/** Latest counted-match date per competition id, from the actual data. */
async function latestActivityByCompetition(): Promise<ReadonlyMap<ID, string>> {
    const latest = new Map<ID, string>();
    for (const match of await loadMatches()) {
        if (!COUNTED_STATUSES.has(match.status)) continue;
        const competitionId = groupContextById.get(match.groupId)?.competition.id;
        if (!competitionId) continue;
        const current = latest.get(competitionId);
        if (!current || match.startsAt > current) latest.set(competitionId, match.startsAt);
    }
    return latest;
}

function hasParticipatingTeams(competitionId: ID): boolean {
    for (const [groupId, context] of groupContextById) {
        if (context.competition.id !== competitionId) continue;
        if ((participationsByGroupId.get(groupId) ?? []).length > 0) return true;
    }
    return false;
}

/**
 * Competitions for the home page, most recently active first. Senior
 * national/international competitions lead (they are the headline product);
 * regional and youth competitions follow by the same activity rule. The
 * full list lives on /competitions — the home page never renders them all.
 */
export async function getHomeCompetitions(limit = 6): Promise<CompetitionView[]> {
    const latest = await latestActivityByCompetition();

    const rank = (competition: (typeof competitions)[number]): number =>
        competition.scope !== "regional" && competition.ageGroup === null ? 0 : 1;

    return [...competitions]
        .sort(
            (a, b) =>
                rank(a) - rank(b) ||
                (latest.get(b.id) ?? "").localeCompare(latest.get(a.id) ?? "") ||
                compareNames(a.name, b.name),
        )
        .slice(0, limit)
        .map(buildCompetitionView);
}

/**
 * The competition highlighted on the home page (standings and banner): the
 * senior national/international competition with the most recent recorded
 * result and a table to show. Falls back to the most recently active
 * competition with teams, so the mock data keeps working too.
 */
export async function getFeaturedCompetitionDetails(): Promise<CompetitionDetails | null> {
    const latest = await latestActivityByCompetition();

    const candidates = [...competitions]
        .filter((competition) => latest.has(competition.id) && hasParticipatingTeams(competition.id))
        .sort((a, b) => {
            const rank = (competition: typeof a): number =>
                competition.scope !== "regional" && competition.ageGroup === null ? 0 : 1;
            return (
                rank(a) - rank(b) ||
                (latest.get(b.id) ?? "").localeCompare(latest.get(a.id) ?? "") ||
                compareNames(a.name, b.name)
            );
        });

    for (const candidate of candidates) {
        const details = await getCompetitionDetails(candidate.slug);
        if (
            details?.stages.some((stage) =>
                stage.groups.some((group) => group.teams.length > 0),
            )
        ) {
            return details;
        }
    }
    return null;
}
