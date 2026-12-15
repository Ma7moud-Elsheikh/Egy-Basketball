import { cache } from "react";
import {
    getCompetitionDetails,
    getFeaturedCompetitionDetails,
    getHomeCompetitions,
} from "@/lib/data";
import type { CompetitionDetails } from "@/types";

// Home page helpers. `cache` shares the result between the sections of ONE request,
// so the standings, the list and the banner do not load the same data three times.
// Only a handful of competitions are loaded here: the imported data has 146,
// and the home page must never render (or even detail-load) all of them.

/** The home-page competition list (most recently active first), with seasons. */
export const getCompetitionOverviews = cache(async (): Promise<CompetitionDetails[]> => {
    const competitions = await getHomeCompetitions(6);
    const details = await Promise.all(
        competitions.map((competition) => getCompetitionDetails(competition.slug)),
    );

    return details.filter((item): item is CompetitionDetails => item !== null);
});

/**
 * The competition highlighted on the home page (standings and banner): the
 * senior national/international competition with the most recent recorded
 * result in the actual data (see getFeaturedCompetitionDetails).
 */
export const getFeaturedCompetition = cache(
    async (): Promise<CompetitionDetails | null> => getFeaturedCompetitionDetails(),
);
