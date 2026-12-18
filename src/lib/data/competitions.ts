import type {
    CompetitionDetails,
    CompetitionFilters,
    CompetitionView,
    GroupView,
    ID,
    LinkedStandingView,
    Match,
    ScoringRules,
    StageView,
    StandingView,
} from "@/types";
import { byScoreThenName, compareNames, scoreQuery } from "./query";
import {
    buildCompetitionView,
    clubById,
    competitionIdsWithContent,
    competitions,
    groupById,
    groups,
    governorateById,
    groupsByStageId,
    loadMatchesByGroupId,
    must,
    participationsByGroupId,
    seasonsByCompetitionId,
    stageById,
    stagesBySeasonId,
    teamById,
} from "./store";

/** Lists competitions, sorted by name. Pass `limit` for previews (home, search). */
export async function getCompetitions(
    filters: CompetitionFilters = {},
    limit?: number,
): Promise<CompetitionView[]> {
    const items = competitions
        // Empty shells (no teams, no matches — e.g. the phantom
        // "Egy Basketball") never appear in lists or search.
        .filter((competition) => competitionIdsWithContent.has(competition.id))
        .filter(
            (competition) =>
                (!filters.scope || competition.scope === filters.scope) &&
                (!filters.gender || competition.gender === filters.gender) &&
                (!filters.ageGroupCode || competition.ageGroup?.code === filters.ageGroupCode) &&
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
                      .map(
                          (group): GroupView => ({
                              ...group,
                              teams: (participationsByGroupId.get(group.id) ?? [])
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

type MutableRow = Omit<StandingView, "rank" | "zone" | "form" | "streak">;

/** Statuses whose result counts in the standings. Appeal-pending does not. */
const COUNTED_STATUSES: readonly Match["status"][] = ["finished", "forfeit", "awarded"];

/**
 * League points of one side of a counted match, from the stage's rules.
 * The forfeiting team gets forfeitPoints (usually 0), never the loss point.
 */
function pointsFor(match: Match, teamId: ID, rules: ScoringRules): number {
    const isHome = match.homeTeamId === teamId;
    const scored = isHome ? match.homeScore : match.awayScore;
    const conceded = isHome ? match.awayScore : match.homeScore;
    if (scored === null || conceded === null) return 0;
    const won = scored > conceded;

    if (match.status === "forfeit") {
        return match.forfeitedByTeamId === teamId ? rules.forfeitPoints : rules.winPoints;
    }
    if (match.status === "awarded") {
        if (match.forfeitedByTeamId === teamId) return rules.forfeitPoints;
        return won ? rules.awardedWinPoints : rules.awardedLossPoints;
    }
    return won ? rules.winPoints : rules.lossPoints;
}

/** Head-to-head league points (then score difference) of `a` against `b` in counted matches. */
function headToHead(
    a: MutableRow,
    b: MutableRow,
    counted: readonly Match[],
    rules: ScoringRules,
): number {
    let points = 0;
    let diff = 0;
    for (const match of counted) {
        const pair = [match.homeTeamId, match.awayTeamId];
        if (!pair.includes(a.teamId) || !pair.includes(b.teamId)) continue;
        points += pointsFor(match, b.teamId, rules) - pointsFor(match, a.teamId, rules);
        const aScore = match.homeTeamId === a.teamId ? match.homeScore : match.awayScore;
        const bScore = match.homeTeamId === b.teamId ? match.homeScore : match.awayScore;
        diff += (bScore ?? 0) - (aScore ?? 0);
    }
    return points || diff;
}

function compareRows(
    a: MutableRow,
    b: MutableRow,
    tieBreakers: readonly string[],
    counted: readonly Match[],
    rules: ScoringRules,
): number {
    for (const criterion of tieBreakers) {
        let result = 0;
        if (criterion === "league_points") result = b.leaguePoints - a.leaguePoints;
        else if (criterion === "head_to_head") result = headToHead(a, b, counted, rules);
        else if (criterion === "wins") result = b.won - a.won;
        else if (criterion === "score_diff") result = b.scoreDiff - a.scoreDiff;
        else if (criterion === "scored") result = b.scored - a.scored;
        else if (criterion === "name") result = compareNames(a.team.name, b.team.name);
        if (result !== 0) return result;
    }
    return compareNames(a.team.name, b.team.name);
}

/**
 * Standings of one group, calculated from counted matches
 * (finished / forfeit / awarded). Appeal-pending matches are reported in
 * `pendingAppeals` but excluded until decided; the group should be marked
 * provisional while one exists. Points and tie-break order come from the
 * stage's rules, never hard-coded values.
 */
export async function getStandings(groupId: ID): Promise<StandingView[]> {
    const group = groupById.get(groupId);
    if (!group) return [];

    const stage = must(stageById, group.stageId, "stage");
    const rules = stage.scoringRules;

    const rows = new Map<ID, MutableRow>();
    for (const participation of participationsByGroupId.get(groupId) ?? []) {
        rows.set(participation.teamId, {
            teamId: participation.teamId,
            team: must(teamById, participation.teamId, "team"),
            played: 0,
            won: 0,
            lost: 0,
            forfeits: 0,
            pendingAppeals: 0,
            scored: 0,
            conceded: 0,
            scoreDiff: 0,
            leaguePoints: 0,
        });
    }

    const counted: Match[] = [];
    const groupMatches = (await loadMatchesByGroupId()).get(groupId) ?? [];
    for (const match of groupMatches) {
        const home = rows.get(match.homeTeamId);
        const away = rows.get(match.awayTeamId);
        if (!home || !away) continue;

        if (match.status === "appeal_pending") {
            home.pendingAppeals += 1;
            away.pendingAppeals += 1;
            continue;
        }
        if (!COUNTED_STATUSES.includes(match.status)) continue;
        if (match.homeScore === null || match.awayScore === null) continue;
        counted.push(match);

        for (const [row, scored, conceded] of [
            [home, match.homeScore, match.awayScore],
            [away, match.awayScore, match.homeScore],
        ] as const) {
            row.played += 1;
            row.scored += scored;
            row.conceded += conceded;
            if (scored > conceded) row.won += 1;
            else row.lost += 1;
            if (match.forfeitedByTeamId === row.teamId) row.forfeits += 1;
            row.leaguePoints += pointsFor(match, row.teamId, rules);
        }
    }

    // Form (last five) and streak per team, from counted matches in date order.
    const chronological = [...counted].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const resultsByTeam = new Map<ID, ("win" | "loss")[]>();
    for (const match of chronological) {
        const homeWon = (match.homeScore ?? 0) > (match.awayScore ?? 0);
        for (const [teamId, won] of [
            [match.homeTeamId, homeWon],
            [match.awayTeamId, !homeWon],
        ] as const) {
            const list = resultsByTeam.get(teamId) ?? [];
            list.push(won ? "win" : "loss");
            resultsByTeam.set(teamId, list);
        }
    }
    const formOf = (teamId: ID) => (resultsByTeam.get(teamId) ?? []).slice(-5);
    const streakOf = (teamId: ID) => {
        const results = resultsByTeam.get(teamId) ?? [];
        if (results.length === 0) return null;
        const type = results[results.length - 1];
        let count = 0;
        for (let i = results.length - 1; i >= 0 && results[i] === type; i -= 1) count += 1;
        return { type, count };
    };

    return [...rows.values()]
        .map((row) => ({
            ...row,
            scoreDiff: row.scored - row.conceded,
            form: formOf(row.teamId),
            streak: streakOf(row.teamId),
        }))
        .sort((a, b) => compareRows(a, b, stage.tieBreakers, counted, rules))
        .map((row, index) => {
            const rank = index + 1;
            const zone =
                group.zones.find((item) => rank >= item.fromRank && rank <= item.toRank)?.kind ??
                null;
            return { ...row, rank, zone };
        });
}

/**
 * Linked-league aggregate table: the points of a stage and its linked stage
 * (senior + U16) combined per CLUB. Returns [] when the stage is not linked.
 * Teams without a club cannot take part in a linked aggregate and are skipped.
 */
export async function getLinkedStandings(stageId: ID): Promise<LinkedStandingView[]> {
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
