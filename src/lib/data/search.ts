import { normalizeSearchText } from "@/lib/text";
import type { SearchResults } from "@/types";
import { getClubs, getCoaches, getPlayers, getTeams } from "./teams";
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
            clubs: [],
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

    const [clubs, teams, competitions, players, coaches, venues, matches, news] = await Promise.all([
        getClubs(filters, page),
        // Imported teams repeat per competition (same club, many squads):
        // fetch a wider ranked page and de-duplicate by name+context below.
        getTeams(filters, { limit: 100 }),
        getCompetitions(filters, limitPerType),
        getPlayers(filters, page),
        getCoaches(filters, page),
        getVenues(filters, page),
        getMatches(filters, page),
        getNews(filters, page),
    ]);

    // Same-named teams are different squads (per competition/category), so
    // they are told apart by their context label instead of collapsed into
    // one unexplained card. Only true name+context duplicates are dropped.
    const seenTeamKeys = new Set<string>();
    const uniqueTeams = teams.items.filter((team) => {
        const key = `${normalizeSearchText(team.name)}|${normalizeSearchText(team.contextLabel ?? "")}`;
        if (seenTeamKeys.has(key)) return false;
        seenTeamKeys.add(key);
        return true;
    });

    return {
        query: trimmed,
        clubs: clubs.items,
        teams: uniqueTeams.slice(0, limitPerType),
        competitions,
        players: players.items,
        coaches: coaches.items,
        venues: venues.items,
        matches: matches.items,
        news: news.items,
    };
}
