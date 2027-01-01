// Seed dataset for the admin dashboard demo (see src/lib/admin/).
//
// Returns the LOCAL snapshot collections (imported real data by
// default, mock with DATA_SOURCE=mock), minus players/coaches: the
// dashboard never edits people (many players are minors). Venues are
// editable like every other public collection (2027-01-01).
//
// Deliberately local even when the public site reads Neon: switching
// the dashboard's own reads/writes is a separate stage, and the seed
// must stay the stable snapshot until then.

import type { AdminDataset } from "@/lib/admin/types";
import { localStore } from "./store";

/** The full editable dataset, as fresh arrays the caller may not mutate into the store. */
export async function getAdminSeed(): Promise<AdminDataset> {
    const {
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
        venues,
    } = localStore;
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
        venues: [...venues],
        matches: [...matches],
        newsCategories: [...newsCategories],
        news: [...news],
    };
}
