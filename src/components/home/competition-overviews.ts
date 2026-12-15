import { cache } from "react";
import { getCompetitionDetails, getCompetitions } from "@/lib/data";
import type { CompetitionDetails } from "@/types";

// Home page helpers. `cache` shares the result between the sections of ONE request,
// so the standings, the list and the banner do not load the same data three times.

/** Every competition with its selected season and structure. */
export const getCompetitionOverviews = cache(async (): Promise<CompetitionDetails[]> => {
    const competitions = await getCompetitions();
    const details = await Promise.all(
        competitions.map((competition) => getCompetitionDetails(competition.slug)),
    );

    return details.filter((item): item is CompetitionDetails => item !== null);
});

function hasTeams(details: CompetitionDetails): boolean {
    return details.stages.some((stage) => stage.groups.some((group) => group.teams.length > 0));
}

/**
 * The competition highlighted on the home page (standings and banner).
 * Placeholder rule: the first competition that has teams.
 * A real backend should provide an explicit "featured" flag.
 */
export async function getFeaturedCompetition(): Promise<CompetitionDetails | null> {
    const overviews = await getCompetitionOverviews();
    return overviews.find(hasTeams) ?? null;
}
