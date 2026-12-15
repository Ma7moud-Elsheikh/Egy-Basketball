import type { CompetitionDetails, Team } from "@/types";

/** Unique teams of the selected season, sorted by name. */
export function getSeasonTeams(details: CompetitionDetails): Team[] {
    const byId = new Map<string, Team>();

    for (const stage of details.stages) {
        for (const group of stage.groups) {
            for (const team of group.teams) byId.set(team.id, team);
        }
    }

    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "ar", { numeric: true }));
}

/** True when at least one group of the selected season has a team. */
export function hasTeams(details: CompetitionDetails): boolean {
    return details.stages.some((stage) => stage.groups.some((group) => group.teams.length > 0));
}
