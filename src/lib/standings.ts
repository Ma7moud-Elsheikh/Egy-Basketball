// Pure standings calculation, extracted from src/lib/data/competitions.ts so
// both the public data layer and the admin dashboard (which recomputes the
// table from its locally edited dataset) share ONE implementation.
//
// The logic is unchanged from the original getStandings: counted statuses are
// finished / forfeit / awarded; appeal-pending matches are reported in
// `pendingAppeals` but excluded until decided; a forfeiting team gets the
// stage's forfeitPoints (usually 0), never the ordinary loss point; points
// and tie-break order come from the stage's rules, never hard-coded values.

import type {
    Group,
    ID,
    Match,
    ScoringRules,
    Stage,
    StandingView,
    Team,
    TeamParticipation,
} from "@/types";

export type ComputeStandingsInput = {
    group: Group;
    stage: Stage;
    /** Participations of the group (extra groups' rows are ignored). */
    participations: readonly TeamParticipation[];
    /** Matches of the group (extra groups' matches are ignored). */
    matches: readonly Match[];
    /** Lookup pool for the participating teams (the full teams list is fine). */
    teams: readonly Team[];
};

type MutableRow = Omit<StandingView, "rank" | "zone" | "form" | "streak">;

/** Statuses whose result counts in the standings. Appeal-pending does not. */
const COUNTED_STATUSES: readonly Match["status"][] = ["finished", "forfeit", "awarded"];

// Same ordering the data layer uses for Arabic names (src/lib/data/query.ts);
// duplicated here so this module stays free of data-layer internals.
function compareNames(a: string, b: string): number {
    return a.localeCompare(b, "ar", { numeric: true });
}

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
 * provisional while one exists.
 *
 * A participation whose team is missing from `teams` is skipped (the public
 * data layer always passes the full teams list, so this only guards the
 * admin's locally edited dataset against a dangling reference).
 */
export function computeStandings({
    group,
    stage,
    participations,
    matches,
    teams,
}: ComputeStandingsInput): StandingView[] {
    const rules = stage.scoringRules;
    const teamById = new Map(teams.map((team) => [team.id, team]));

    const rows = new Map<ID, MutableRow>();
    for (const participation of participations) {
        if (participation.groupId !== group.id) continue;
        const team = teamById.get(participation.teamId);
        if (!team) continue;
        rows.set(participation.teamId, {
            teamId: participation.teamId,
            team,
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
    for (const match of matches) {
        if (match.groupId !== group.id) continue;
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
