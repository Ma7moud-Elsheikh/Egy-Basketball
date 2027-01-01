import type { CompetitionDetails, StageView, Team } from "@/types";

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

export type SeasonTeamEntry = {
    team: Team;
    /** «المرحلة · المجموعة» — passed to the card so same-named teams differ. */
    contextLabel: string;
};

export type SeasonTeamSection = {
    stage: StageView;
    groups: { group: StageView["groups"][number]; entries: SeasonTeamEntry[] }[];
};

/**
 * Participating teams grouped under their stage and group (phase 4).
 * De-duplication is by team id only: the same team reaching a knockout
 * stage shows once, under its first group, while two different teams that
 * merely share a name both show, told apart by their context label.
 * Groups/sections left empty by de-duplication are dropped.
 */
export function groupSeasonTeams(stages: readonly StageView[]): {
    total: number;
    sections: SeasonTeamSection[];
} {
    const seen = new Set<string>();
    const sections: SeasonTeamSection[] = [];

    for (const stage of stages) {
        const groups: SeasonTeamSection["groups"] = [];
        for (const group of stage.groups) {
            const entries: SeasonTeamEntry[] = [];
            for (const team of group.teams) {
                if (seen.has(team.id)) continue;
                seen.add(team.id);
                entries.push({ team, contextLabel: `${stage.name} · ${group.name}` });
            }
            entries.sort((a, b) => a.team.name.localeCompare(b.team.name, "ar", { numeric: true }));
            if (entries.length > 0) groups.push({ group, entries });
        }
        if (groups.length > 0) sections.push({ stage, groups });
    }

    return { total: seen.size, sections };
}
