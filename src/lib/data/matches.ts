import { getCairoDateKey, getNow } from "@/lib/time";
import type { Match, MatchFilters, MatchStatus, MatchView, Page, PageParams } from "@/types";
import { paginate } from "./paginate";
import { scoreQuery } from "./query";
import { getStore } from "./store";

/**
 * Lists matches. Sorted by start time, oldest first unless `order` is "desc".
 * Filtering happens on the raw rows and views are built only for the returned
 * page, so listing stays fast with thousands of imported matches.
 */
export async function getMatches(
    filters: MatchFilters = {},
    page: PageParams = {},
): Promise<Page<MatchView>> {
    const { buildMatchView, groupContextById, loadMatches, teamById, venueById } = await getStore();
    const all = await loadMatches();
    // The site's clock (mockable in tests), not the device clock:
    // "not started yet" must agree with every other date decision.
    const nowMs = (await getNow()).getTime();

    const filtered = all.filter((match) => {
        // One record with a broken reference or an unparseable date must
        // never take the whole list down (2026-12-25: the results tab
        // showed the server error page live). buildMatchView throws on a
        // missing team/group/venue, and the day grouping throws on an
        // invalid date, so such a record is skipped here instead of
        // failing every tab that surfaces it. Valid records are untouched.
        if (!teamById.has(match.homeTeamId) || !teamById.has(match.awayTeamId)) return false;
        if (!groupContextById.has(match.groupId)) return false;
        if (match.venueId && !venueById.has(match.venueId)) return false;
        if (!Number.isFinite(Date.parse(match.startsAt))) return false;

        if (filters.status && filters.status.length > 0 && !filters.status.includes(match.status)) {
            return false;
        }
        if (
            filters.notStartedYet &&
            match.status === "scheduled" &&
            !match.startsAtIsDateOnly &&
            Date.parse(match.startsAt) < nowMs
        ) {
            return false;
        }
        if (filters.groupId && match.groupId !== filters.groupId) return false;
        if (filters.venueId && match.venueId !== filters.venueId) return false;
        if (filters.venueName) {
            // The name the match card shows: the venue record's name, or
            // the venue text the match itself carries (no venueId).
            const displayedVenue = match.venueId
                ? venueById.get(match.venueId)?.name
                : match.venueName;
            if (displayedVenue !== filters.venueName) return false;
        }
        if (
            filters.teamId &&
            match.homeTeamId !== filters.teamId &&
            match.awayTeamId !== filters.teamId
        ) {
            return false;
        }
        if (
            filters.teamIds &&
            filters.teamIds.length > 0 &&
            !filters.teamIds.includes(match.homeTeamId) &&
            !filters.teamIds.includes(match.awayTeamId)
        ) {
            return false;
        }

        const context = groupContextById.get(match.groupId);
        if (filters.competitionId && context?.competition.id !== filters.competitionId) {
            return false;
        }
        if (filters.gender && context?.competition.gender !== filters.gender) return false;
        if (filters.scope && context?.competition.scope !== filters.scope) return false;
        if (filters.ageGroupCode) {
            const code = context?.competition.ageGroup?.code ?? "senior";
            if (code !== filters.ageGroupCode) return false;
        }
        if (filters.seasonId && context?.season.id !== filters.seasonId) return false;

        if (filters.date || filters.from || filters.to) {
            const dayKey = getCairoDateKey(match.startsAt);
            if (filters.date && dayKey !== filters.date) return false;
            if (filters.from && dayKey < filters.from) return false;
            if (filters.to && dayKey > filters.to) return false;
        }

        return true;
    });

    if (filters.order === "desc") filtered.reverse();

    // With a text query, relevance leads (a team-name match above a mere
    // competition-name mention) and the chosen date order breaks ties.
    const ranked = filters.query
        ? filtered
              .map((match, index) => {
                  const context = groupContextById.get(match.groupId);
                  return {
                      match,
                      index,
                      score:
                          scoreQuery(filters.query, [
                              { text: teamById.get(match.homeTeamId)?.name, weight: 3 },
                              { text: teamById.get(match.awayTeamId)?.name, weight: 3 },
                              { text: context?.competition.name, weight: 1 },
                              {
                                  text: match.venueId
                                      ? venueById.get(match.venueId)?.name
                                      : match.venueName,
                                  weight: 1,
                              },
                          ]) ?? -1,
                  };
              })
              .filter((entry) => entry.score >= 0)
              .sort((a, b) => b.score - a.score || a.index - b.index)
              .map((entry) => entry.match)
        : filtered;

    const result = paginate(ranked, page);
    return {
        items: result.items.map(buildMatchView),
        nextCursor: result.nextCursor,
        total: result.total,
    };
}

/**
 * Every venue name a match card can show, for the matches filter: the
 * union of all venue records and every venue text carried by a match
 * (most imported matches name their venue as text with no venueId, so
 * venue records alone missed venues visible in the results). Full names,
 * never stripped of their parenthetical part. Sorted by name.
 */
export async function getMatchVenueOptions(): Promise<string[]> {
    const { loadMatches, venueById, venues } = await getStore();
    const names = new Set<string>(venues.map((venue) => venue.name));
    for (const match of await loadMatches()) {
        const displayed = match.venueId ? venueById.get(match.venueId)?.name : match.venueName;
        if (displayed) names.add(displayed);
    }
    return [...names].sort((a, b) => a.localeCompare(b, "ar"));
}

/** One match with everything needed to render its page, or null when it does not exist. */
export async function getMatchById(id: string): Promise<MatchView | null> {
    const { buildMatchView, loadMatches } = await getStore();
    const match = (await loadMatches()).find((item) => item.id === id);
    return match ? buildMatchView(match) : null;
}

/** Matches scheduled for today (Cairo day), in any status, soonest first. */
export async function getTodayMatches(limit = 100): Promise<MatchView[]> {
    const today = getCairoDateKey(await getNow());
    return (await getMatches({ date: today }, { limit })).items;
}

/** Matches being played right now. */
export async function getLiveMatches(): Promise<MatchView[]> {
    return (await getMatches({ status: ["live"] }, { limit: 100 })).items;
}

/**
 * THE definition of «المباريات القادمة» everywhere (Stage 3,
 * 2026-12-31): from today (Cairo day) onward, live included,
 * postponed/cancelled kept visible so fans know what happened, and a
 * scheduled match whose kick-off already passed is awaiting its
 * result — not upcoming. The matches tab, team/club/competition/
 * venue sections and getUpcomingMatches all use this one definition;
 * before, each section had its own status list and they disagreed.
 */
export const UPCOMING_MATCH_STATUSES: readonly MatchStatus[] = [
    "scheduled",
    "live",
    "postponed",
    "cancelled",
];

export function upcomingMatchFilters(today: string, extra: MatchFilters = {}): MatchFilters {
    return {
        ...extra,
        from: today,
        status: [...UPCOMING_MATCH_STATUSES],
        notStartedYet: true,
    };
}

/** Same predicate for already-loaded match rows (venue summary). */
export function isUpcomingMatch(
    match: Pick<Match, "status" | "startsAt" | "startsAtIsDateOnly">,
    today: string,
    now: Date = new Date(),
): boolean {
    if (!UPCOMING_MATCH_STATUSES.includes(match.status)) return false;
    if (getCairoDateKey(match.startsAt) < today) return false;
    if (
        match.status === "scheduled" &&
        !match.startsAtIsDateOnly &&
        Date.parse(match.startsAt) < now.getTime()
    ) {
        return false;
    }
    return true;
}

/** Upcoming matches (canonical definition above), soonest first. */
export async function getUpcomingMatches(limit = 10): Promise<MatchView[]> {
    const today = getCairoDateKey(await getNow());
    return (await getMatches(upcomingMatchFilters(today), { limit })).items;
}

/** Decided matches (finished, forfeit or awarded), most recent first. Appeal-pending results are not final yet. */
export async function getRecentResults(limit = 10): Promise<MatchView[]> {
    return (
        await getMatches({ status: ["finished", "forfeit", "awarded"], order: "desc" }, { limit })
    ).items;
}
