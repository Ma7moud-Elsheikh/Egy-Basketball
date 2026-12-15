import matchesJson from "@/data/mock/matches.json";
import newsJson from "@/data/mock/news.json";
import { coachAssignments, competitions, publicRoster, teams, venues } from "./store";

// Identifiers of every public page, for the sitemap.
// Slugs are used for competitions, teams, venues and news.
// Ids are used for matches, players (person id) and coaches (person id).
export type SitemapEntries = {
    competitions: string[];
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
 * Lists every public page of the site.
 * The mock version reads the fixtures directly and never reads the clock,
 * so the sitemap can be prerendered. A real backend replaces it with its own queries.
 */
export async function getSitemapEntries(): Promise<SitemapEntries> {
    return {
        competitions: competitions.map((item) => item.slug),
        teams: teams.map((item) => item.slug),
        venues: venues.map((item) => item.slug),
        coaches: unique(coachAssignments.map((item) => item.personId)),
        players: unique(publicRoster.map((entry) => entry.personId)),
        matches: matchesJson.map((item) => item.id),
        news: newsJson.map((item) => item.slug),
    };
}
