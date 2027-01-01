import type {
    CompetitionDetails,
    CompetitionFilters,
    CompetitionView,
    GroupView,
    ID,
    LinkedStandingView,
    StageView,
    StandingView,
} from "@/types";
import { computeStandings } from "@/lib/standings";
import { byScoreThenName, compareNames, scoreQuery } from "./query";
import { getStore } from "./store";

/** Lists competitions, sorted by name. Pass `limit` for previews (home, search). */
export async function getCompetitions(
    filters: CompetitionFilters = {},
    limit?: number,
): Promise<CompetitionView[]> {
    const { buildCompetitionView, competitionIdsWithContent, competitions, governorateById } =
        await getStore();
    const items = competitions
        // Empty shells (no teams, no matches — e.g. the phantom
        // "Egy Basketball") never appear in lists or search.
        .filter((competition) => competitionIdsWithContent.has(competition.id))
        .filter(
            (competition) =>
                (!filters.scope || competition.scope === filters.scope) &&
                (!filters.gender || competition.gender === filters.gender) &&
                (!filters.ageGroupCode ||
                    // «كبار»: senior competitions carry no age group at all
                    // (same convention as the matches age filter).
                    (filters.ageGroupCode === "senior"
                        ? !competition.ageGroup
                        : competition.ageGroup?.code === filters.ageGroupCode)) &&
                (!filters.governorateId || competition.governorateId === filters.governorateId),
        )
        .map((competition) => ({
            competition,
            name: competition.name,
            score:
                scoreQuery(filters.query, [
                    { text: competition.name, weight: 3 },
                    { text: competition.nameEn, weight: 2 },
                    { text: competition.ageGroup?.label, weight: 1 },
                    {
                        text: competition.governorateId
                            ? governorateById.get(competition.governorateId)?.name
                            : null,
                        weight: 1,
                    },
                ]) ?? -1,
        }))
        .filter((entry) => entry.score >= 0)
        .sort(byScoreThenName)
        .map((entry) => entry.competition);

    return (limit === undefined ? items : items.slice(0, limit)).map(buildCompetitionView);
}

/**
 * Competitions offered in filter dropdowns (teams page): everything with
 * content PLUS competitions added from the dashboard, even before they
 * have a season, teams or matches (phase 4 — a new dashboard competition
 * must be selectable immediately). Imported empty shells stay out.
 */
export async function getCompetitionsForFilter(): Promise<CompetitionView[]> {
    const {
        buildCompetitionView,
        competitionIdsWithContent,
        competitions,
        dashboardCompetitionIds,
    } = await getStore();
    return competitions
        .filter(
            (competition) =>
                competitionIdsWithContent.has(competition.id) ||
                dashboardCompetitionIds.has(competition.id),
        )
        .sort((a, b) => compareNames(a.name, b.name))
        .map(buildCompetitionView);
}

export async function getCompetitionBySlug(slug: string): Promise<CompetitionView | null> {
    const { buildCompetitionView, competitions } = await getStore();
    const competition = competitions.find((item) => item.slug === slug);
    return competition ? buildCompetitionView(competition) : null;
}

/** A competition with its seasons and the stage > group > team structure of one season. */
export async function getCompetitionDetails(
    slug: string,
    seasonId?: ID,
): Promise<CompetitionDetails | null> {
    const {
        buildCompetitionView,
        competitions,
        groupsByStageId,
        must,
        participationsByGroupId,
        seasonsByCompetitionId,
        stagesBySeasonId,
        teamById,
    } = await getStore();
    const competition = competitions.find((item) => item.slug === slug);
    if (!competition) return null;

    const competitionSeasons = [...(seasonsByCompetitionId.get(competition.id) ?? [])].sort(
        (a, b) => b.label.localeCompare(a.label),
    );

    const selected =
        competitionSeasons.find((season) => season.id === seasonId) ??
        competitionSeasons.find((season) => season.isCurrent) ??
        competitionSeasons[0] ??
        null;

    const stageViews: StageView[] = selected
        ? [...(stagesBySeasonId.get(selected.id) ?? [])]
              .sort((a, b) => a.order - b.order)
              .map((stage) => ({
                  ...stage,
                  groups: [...(groupsByStageId.get(stage.id) ?? [])]
                      .sort((a, b) => a.order - b.order)
                      .map((group): GroupView => ({
                          ...group,
                          teams: (participationsByGroupId.get(group.id) ?? [])
                              .map((participation) => must(teamById, participation.teamId, "team"))
                              .sort((a, b) => compareNames(a.name, b.name)),
                      })),
              }))
        : [];

    return {
        competition: buildCompetitionView(competition),
        seasons: competitionSeasons,
        season: selected,
        stages: stageViews,
    };
}

/**
 * Standings of one group, calculated from counted matches
 * (finished / forfeit / awarded). Appeal-pending matches are reported in
 * `pendingAppeals` but excluded until decided; the group should be marked
 * provisional while one exists. Points and tie-break order come from the
 * stage's rules, never hard-coded values.
 *
 * This computed table is the ONE display source for standings (batch 6):
 * the published tables in the imported snapshot are an internal
 * verification reference only and are never rendered
 * (docs/STANDINGS_VERIFICATION_2026-12-26.md).
 *
 * The calculation itself lives in "@/lib/standings" (computeStandings) so
 * the admin dashboard recomputes tables from its edited dataset with the
 * exact same logic.
 */
export async function getStandings(groupId: ID): Promise<StandingView[]> {
    const { groupById, loadMatchesByGroupId, must, participationsByGroupId, stageById, teams } =
        await getStore();
    const group = groupById.get(groupId);
    if (!group) return [];

    const stage = must(stageById, group.stageId, "stage");
    const groupMatches = (await loadMatchesByGroupId()).get(groupId) ?? [];

    return computeStandings({
        group,
        stage,
        participations: participationsByGroupId.get(groupId) ?? [],
        matches: groupMatches,
        teams,
    });
}

/**
 * Linked-league aggregate table: the points of a stage and its linked stage
 * (senior + U16) combined per CLUB. Returns [] when the stage is not linked.
 * Teams without a club cannot take part in a linked aggregate and are skipped.
 */
export async function getLinkedStandings(stageId: ID): Promise<LinkedStandingView[]> {
    const { clubById, groups, must, stageById } = await getStore();
    const stage = stageById.get(stageId);
    if (!stage?.linkedStageId) return [];
    const linked = stageById.get(stage.linkedStageId);
    if (!linked) return [];

    const groupIds = groups
        .filter((group) => group.stageId === stage.id || group.stageId === linked.id)
        .map((group) => group.id);
    const tables = await Promise.all(groupIds.map((groupId) => getStandings(groupId)));

    type MutableClubRow = Omit<LinkedStandingView, "rank" | "scoreDiff">;
    const byClub = new Map<ID, MutableClubRow>();
    for (const row of tables.flat()) {
        const clubId = row.team.clubId;
        if (!clubId) continue;
        const current = byClub.get(clubId) ?? {
            clubId,
            club: must(clubById, clubId, "club"),
            teamIds: [],
            played: 0,
            won: 0,
            lost: 0,
            forfeits: 0,
            pendingAppeals: 0,
            scored: 0,
            conceded: 0,
            leaguePoints: 0,
        };
        if (!current.teamIds.includes(row.teamId)) current.teamIds.push(row.teamId);
        current.played += row.played;
        current.won += row.won;
        current.lost += row.lost;
        current.forfeits += row.forfeits;
        current.pendingAppeals += row.pendingAppeals;
        current.scored += row.scored;
        current.conceded += row.conceded;
        current.leaguePoints += row.leaguePoints;
        byClub.set(clubId, current);
    }

    // Aggregate ties use the stage's criteria minus head-to-head (different
    // teams per side make it meaningless at club level).
    const criteria = stage.tieBreakers.filter((item) => item !== "head_to_head");
    return [...byClub.values()]
        .map((row) => ({ ...row, scoreDiff: row.scored - row.conceded }))
        .sort((a, b) => {
            for (const criterion of criteria) {
                let result = 0;
                if (criterion === "league_points") result = b.leaguePoints - a.leaguePoints;
                else if (criterion === "wins") result = b.won - a.won;
                else if (criterion === "score_diff") result = b.scoreDiff - a.scoreDiff;
                else if (criterion === "scored") result = b.scored - a.scored;
                else if (criterion === "name") result = compareNames(a.club.name, b.club.name);
                if (result !== 0) return result;
            }
            return compareNames(a.club.name, b.club.name);
        })
        .map((row, index) => ({ ...row, rank: index + 1 }));
}
