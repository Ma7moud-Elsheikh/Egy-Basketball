import { seedStatsPages } from "@/lib/stats-pages";
import { searchStatsPages } from "@/lib/stats-search";
import { normalizeSearchText } from "@/lib/text";
import type { SearchResults, StatsSearchResult } from "@/types";
import { dedupeByKey, dedupeClubs, dedupeTeams } from "./dedupe";
import { getClubs, getCoaches, getPlayers, getTeams } from "./teams";
import { getCompetitions } from "./competitions";
import { getMatches } from "./matches";
import { getNews } from "./news";
import { getVenues } from "./venues";

const MIN_QUERY_LENGTH = 2;

/**
 * Published stats pages matching the query. getPublicStatsPages() is
 * tag-cached (daily revalidate; dashboard saves invalidate the tag),
 * so this is a cache read, not a Neon pull per search. A failure here
 * must never take the whole search down with it: stats results are
 * simply absent, exactly as when no page is published.
 */
async function searchPublishedStatsPages(
    query: string,
    limit: number,
): Promise<StatsSearchResult[]> {
    try {
        const { getPublicStatsPages } = await import("@/lib/server/content");
        return searchStatsPages(await getPublicStatsPages(), query, limit);
    } catch {
        // Outside the Next runtime (unit tests) the cached reader
        // cannot run. With no database configured its answer would
        // be the seed anyway, so mirror exactly that; with a
        // database, never resurrect seed pages over a failure.
        return process.env.DATABASE_URL
            ? []
            : searchStatsPages(seedStatsPages(), query, limit);
    }
}

/** Searches every public entity type at once. Short queries return empty results. */
export async function searchAll(query: string, limitPerType = 5): Promise<SearchResults> {
    const trimmed = query.trim();

    if (normalizeSearchText(trimmed).length < MIN_QUERY_LENGTH) {
        return {
            query: trimmed,
            clubs: [],
            teams: [],
            competitions: [],
            players: [],
            coaches: [],
            venues: [],
            matches: [],
            news: [],
            statsPages: [],
        };
    }

    const page = { limit: limitPerType };
    const filters = { query: trimmed };

    // Clubs, teams, competitions and news repeat in the source, so fetch a
    // wider ranked page for them and de-duplicate for display below BEFORE
    // cutting to the per-type limit; otherwise duplicates fill the slots.
    const widePage = { limit: 100 };
    const [clubs, teams, competitions, players, coaches, venues, matches, news, statsPages] =
        await Promise.all([
            getClubs(filters, widePage),
            getTeams(filters, widePage),
            getCompetitions(filters, 100),
            getPlayers(filters, page),
            getCoaches(filters, page),
            getVenues(filters, page),
            getMatches(filters, page),
            getNews(filters, widePage),
            searchPublishedStatsPages(trimmed, limitPerType),
        ]);

    // Display de-duplication only (see dedupe.ts for the limits): cards
    // that would render indistinguishable are shown once, while same-named
    // records told apart by place, branch or competition context stay.
    const uniqueTeams = dedupeTeams(teams.items);
    const uniqueClubs = dedupeClubs(clubs.items);
    const uniqueCompetitions = dedupeByKey(
        competitions,
        (competition) =>
            `${normalizeSearchText(competition.name)}|${normalizeSearchText(competition.scope ?? "")}`,
    );
    const uniqueNews = dedupeByKey(news.items, (item) => normalizeSearchText(item.title));
    const uniqueVenues = dedupeByKey(venues.items, (venue) => normalizeSearchText(venue.name));

    return {
        query: trimmed,
        clubs: uniqueClubs.slice(0, limitPerType),
        teams: uniqueTeams.slice(0, limitPerType),
        competitions: uniqueCompetitions.slice(0, limitPerType),
        players: players.items,
        coaches: coaches.items,
        venues: uniqueVenues.slice(0, limitPerType),
        matches: matches.items,
        news: uniqueNews.slice(0, limitPerType),
        statsPages,
    };
}
