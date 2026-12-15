import type {
    CompetitionDetails,
    CompetitionFilters,
    CompetitionView,
    GroupView,
    ID,
    StageView,
    StandingView,
} from "@/types";
import { compareNames, includesQuery } from "./query";
import {
    buildCompetitionView,
    competitions,
    groupById,
    groups,
    loadMatches,
    must,
    participations,
    seasons,
    stageById,
    stages,
    teamById,
} from "./store";

/** Lists competitions, sorted by name. */
export async function getCompetitions(
    filters: CompetitionFilters = {},
): Promise<CompetitionView[]> {
    return competitions
        .map(buildCompetitionView)
        .filter(
            (competition) =>
                (!filters.gender || competition.gender === filters.gender) &&
                (!filters.ageGroupCode || competition.ageGroup.code === filters.ageGroupCode) &&
                (!filters.governorateId || competition.governorateId === filters.governorateId) &&
                includesQuery(
                    filters.query,
                    competition.name,
                    competition.ageGroup.label,
                    competition.governorate.name,
                ),
        )
        .sort((a, b) => compareNames(a.name, b.name));
}

export async function getCompetitionBySlug(slug: string): Promise<CompetitionView | null> {
    const competition = competitions.find((item) => item.slug === slug);
    return competition ? buildCompetitionView(competition) : null;
}

/** A competition with its seasons and the stage > group > team structure of one season. */
export async function getCompetitionDetails(
    slug: string,
    seasonId?: ID,
): Promise<CompetitionDetails | null> {
    const competition = competitions.find((item) => item.slug === slug);
    if (!competition) return null;

    const competitionSeasons = seasons
        .filter((season) => season.competitionId === competition.id)
        .sort((a, b) => b.label.localeCompare(a.label));

    const selected =
        competitionSeasons.find((season) => season.id === seasonId) ??
        competitionSeasons.find((season) => season.isCurrent) ??
        competitionSeasons[0] ??
        null;

    const stageViews: StageView[] = selected
        ? stages
              .filter((stage) => stage.seasonId === selected.id)
              .sort((a, b) => a.order - b.order)
              .map((stage) => ({
                  ...stage,
                  groups: groups
                      .filter((group) => group.stageId === stage.id)
                      .sort((a, b) => a.order - b.order)
                      .map(
                          (group): GroupView => ({
                              ...group,
                              teams: participations
                                  .filter((participation) => participation.groupId === group.id)
                                  .map((participation) =>
                                      must(teamById, participation.teamId, "team"),
                                  )
                                  .sort((a, b) => compareNames(a.name, b.name)),
                          }),
                      ),
              }))
        : [];

    return {
        competition: buildCompetitionView(competition),
        seasons: competitionSeasons,
        season: selected,
        stages: stageViews,
    };
}

type MutableRow = Omit<StandingView, "rank">;

/**
 * Standings of one group, calculated from finished matches.
 * League points use the stage's scoring rules, never hard-coded values.
 *
 * PLACEHOLDER tie-break order: league points, score difference, points scored, name.
 * The official rules must come from the client.
 */
export async function getStandings(groupId: ID): Promise<StandingView[]> {
    const group = groupById.get(groupId);
    if (!group) return [];

    const { winPoints, lossPoints } = must(stageById, group.stageId, "stage").scoringRules;

    const rows = new Map<ID, MutableRow>();
    for (const participation of participations) {
        if (participation.groupId !== groupId) continue;
        rows.set(participation.teamId, {
            teamId: participation.teamId,
            team: must(teamById, participation.teamId, "team"),
            played: 0,
            won: 0,
            lost: 0,
            scored: 0,
            conceded: 0,
            scoreDiff: 0,
            leaguePoints: 0,
        });
    }

    const addResult = (row: MutableRow, scored: number, conceded: number): void => {
        row.played += 1;
        row.scored += scored;
        row.conceded += conceded;
        if (scored > conceded) row.won += 1;
        else row.lost += 1;
    };

    for (const match of await loadMatches()) {
        if (match.groupId !== groupId || match.status !== "finished") continue;
        if (match.homeScore === null || match.awayScore === null) continue;

        const home = rows.get(match.homeTeamId);
        const away = rows.get(match.awayTeamId);
        if (!home || !away) continue;

        addResult(home, match.homeScore, match.awayScore);
        addResult(away, match.awayScore, match.homeScore);
    }

    return [...rows.values()]
        .map((row) => ({
            ...row,
            scoreDiff: row.scored - row.conceded,
            leaguePoints: row.won * winPoints + row.lost * lossPoints,
        }))
        .sort(
            (a, b) =>
                b.leaguePoints - a.leaguePoints ||
                b.scoreDiff - a.scoreDiff ||
                b.scored - a.scored ||
                compareNames(a.team.name, b.team.name),
        )
        .map((row, index) => ({ ...row, rank: index + 1 }));
}
