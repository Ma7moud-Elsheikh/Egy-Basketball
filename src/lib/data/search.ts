import { normalizeSearchText } from "@/lib/text";
import type { SearchResults } from "@/types";
import { getCoaches, getPlayers, getTeams } from "./teams";
import { getCompetitions } from "./competitions";
import { getMatches } from "./matches";
import { getNews } from "./news";
import { getVenues } from "./venues";

const MIN_QUERY_LENGTH = 2;

/** Searches every public entity type at once. Short queries return empty results. */
export async function searchAll(query: string, limitPerType = 5): Promise<SearchResults> {
    const trimmed = query.trim();

    if (normalizeSearchText(trimmed).length < MIN_QUERY_LENGTH) {
        return {
            query: trimmed,
            teams: [],
            competitions: [],
            players: [],
            coaches: [],
            venues: [],
            matches: [],
            news: [],
        };
    }

    const page = { limit: limitPerType };
    const filters = { query: trimmed };

    const [teams, competitions, players, coaches, venues, matches, news] = await Promise.all([
        getTeams(filters, page),
        getCompetitions(filters),
        getPlayers(filters, page),
        getCoaches(filters, page),
        getVenues(filters, page),
        getMatches(filters, page),
        getNews(filters, page),
    ]);

    return {
        query: trimmed,
        teams: teams.items,
        competitions: competitions.slice(0, limitPerType),
        players: players.items,
        coaches: coaches.items,
        venues: venues.items,
        matches: matches.items,
        news: news.items,
    };
}
