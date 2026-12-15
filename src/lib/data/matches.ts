import { getCairoDateKey, getNow } from "@/lib/time";
import type { MatchFilters, MatchView, Page, PageParams } from "@/types";
import { paginate } from "./paginate";
import { includesQuery } from "./query";
import { buildMatchView, loadMatches } from "./store";

/** Lists matches. Sorted by start time, oldest first unless `order` is "desc". */
export async function getMatches(
    filters: MatchFilters = {},
    page: PageParams = {},
): Promise<Page<MatchView>> {
    const all = (await loadMatches()).map(buildMatchView);

    const filtered = all.filter((match) => {
        const dayKey = getCairoDateKey(match.startsAt);

        if (filters.status && filters.status.length > 0 && !filters.status.includes(match.status)) {
            return false;
        }
        if (filters.competitionId && match.competition.id !== filters.competitionId) return false;
        if (filters.seasonId && match.season.id !== filters.seasonId) return false;
        if (filters.groupId && match.group.id !== filters.groupId) return false;
        if (filters.venueId && match.venueId !== filters.venueId) return false;
        if (
            filters.teamId &&
            match.homeTeamId !== filters.teamId &&
            match.awayTeamId !== filters.teamId
        ) {
            return false;
        }
        if (filters.date && dayKey !== filters.date) return false;
        if (filters.from && dayKey < filters.from) return false;
        if (filters.to && dayKey > filters.to) return false;

        return includesQuery(
            filters.query,
            match.homeTeam.name,
            match.awayTeam.name,
            match.competition.name,
            match.venue?.name,
        );
    });

    if (filters.order === "desc") filtered.reverse();

    return paginate(filtered, page);
}

/** One match with everything needed to render its page, or null when it does not exist. */
export async function getMatchById(id: string): Promise<MatchView | null> {
    const match = (await loadMatches()).find((item) => item.id === id);
    return match ? buildMatchView(match) : null;
}

/** Every match scheduled for today (Cairo day), in any status. */
export async function getTodayMatches(): Promise<MatchView[]> {
    const today = getCairoDateKey(await getNow());
    return (await getMatches({ date: today }, { limit: 100 })).items;
}

/** Matches being played right now. */
export async function getLiveMatches(): Promise<MatchView[]> {
    return (await getMatches({ status: ["live"] }, { limit: 100 })).items;
}

/** Scheduled matches from today onward, soonest first. */
export async function getUpcomingMatches(limit = 10): Promise<MatchView[]> {
    const today = getCairoDateKey(await getNow());
    return (await getMatches({ status: ["scheduled"], from: today }, { limit })).items;
}

/** Decided matches (finished, forfeit or awarded), most recent first. Appeal-pending results are not final yet. */
export async function getRecentResults(limit = 10): Promise<MatchView[]> {
    return (
        await getMatches({ status: ["finished", "forfeit", "awarded"], order: "desc" }, { limit })
    ).items;
}
