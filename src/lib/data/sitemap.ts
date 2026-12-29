import { getStore } from "./store";

// Identifiers of every public page, for the sitemap.
// Slugs are used for competitions, teams, venues and news.
// Ids are used for matches, players (person id) and coaches (person id).
export type SitemapEntries = {
    competitions: string[];
    clubs: string[];
    teams: string[];
    venues: string[];
    coaches: string[];
    /** Public players only. */
    players: string[];
    matches: string[];
    news: string[];
};

const unique = (values: readonly string[]): string[] => [...new Set(values)];

/**
 * Lists every public page of the selected dataset. Team slugs are already
 * unique after adaptation, and empty collections (players/coaches/venues in
 * the imported data) simply contribute nothing.
 */
export async function getSitemapEntries(): Promise<SitemapEntries> {
    const {
        clubs,
        coachAssignments,
        competitionIdsWithContent,
        competitions,
        loadMatches,
        loadNews,
        publicRoster,
        teams,
        venues,
    } = await getStore();
    const [matches, news] = await Promise.all([loadMatches(), loadNews()]);
    return {
        competitions: competitions
            .filter((item) => competitionIdsWithContent.has(item.id))
            .map((item) => item.slug),
        clubs: clubs.filter((item) => item.nameIsRecorded).map((item) => item.slug),
        teams: teams.map((item) => item.slug),
        venues: venues.map((item) => item.slug),
        coaches: unique(coachAssignments.map((item) => item.personId)),
        players: unique(publicRoster.map((entry) => entry.personId)),
        matches: matches.map((item) => item.id),
        news: news.map((item) => item.slug),
    };
}
