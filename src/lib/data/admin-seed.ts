// Seed dataset for the admin dashboard demo (see src/lib/admin/).
//
// Returns the current collections exactly as the public site reads them
// (imported real data by default, mock with DATA_SOURCE=mock), minus
// players/coaches/venues: the dashboard never edits people (many players
// are minors) and venue editing is out of scope for the demo.
//
// When the real backend lands, this reads from Postgres/Neon instead and
// the route serving it must require an authenticated admin session.

import type { AdminDataset } from "@/lib/admin/types";
import {
    clubs,
    competitions,
    governorates,
    groups,
    loadMatches,
    loadNews,
    newsCategories,
    participations,
    seasons,
    stages,
    teams,
} from "./store";

/** The full editable dataset, as fresh arrays the caller may not mutate into the store. */
export async function getAdminSeed(): Promise<AdminDataset> {
    const [matches, news] = await Promise.all([loadMatches(), loadNews()]);
    return {
        governorates: [...governorates],
        competitions: [...competitions],
        seasons: [...seasons],
        stages: [...stages],
        groups: [...groups],
        participations: [...participations],
        clubs: [...clubs],
        teams: [...teams],
        matches: [...matches],
        newsCategories: [...newsCategories],
        news: [...news],
    };
}
