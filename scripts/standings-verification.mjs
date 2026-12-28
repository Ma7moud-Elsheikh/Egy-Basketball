// Internal verification of the published standings tables against the
// tables computed from the recorded matches (batch 6, 2026-12-26).
//
// Display decision: the ONE display source is the computed table
// (src/lib/standings.ts via getStandings). The published tables in
// src/data/imported/published-standings.json are never rendered; they are
// an internal cross-check only (the adapter uses them to flag a computed
// table provisional when it covers fewer played matches). This script
// quantifies how far the two sources diverge, so the differences are
// documented instead of shown to visitors as duplicate contradictory
// tables. Report: docs/STANDINGS_VERIFICATION_2026-12-26.md
//
// Usage: node scripts/standings-verification.mjs [--json]

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) =>
    JSON.parse(readFileSync(join(root, "src/data/imported", `${name}.json`), "utf8"));

const groups = read("groups");
const stages = read("stages");
const seasons = read("seasons");
const competitions = read("competitions");
const teams = read("teams");
const participations = read("participations");
const matches = read("matches");
const published = read("published-standings");

const byId = (items) => new Map(items.map((item) => [item.id, item]));
const groupById = byId(groups);
const stageById = byId(stages);
const seasonById = byId(seasons);
const competitionById = byId(competitions);
const teamById = byId(teams);

function contextOf(groupId) {
    const group = groupById.get(groupId);
    const stage = stageById.get(group.stageId);
    const season = seasonById.get(stage.seasonId);
    const competition = competitionById.get(season.competitionId);
    return { group, stage, season, competition };
}

// Same name normalisation the search uses, so «الاهلي» matches «الأهلي».
function normalizeName(name) {
    return name
        .replace(/\s*\(\s*/g, " (")
        .replace(/\s*\)/g, ")")
        .replace(/[ً-ٰٟ]/g, "")
        .replace(/[إأآ]/g, "ا")
        .replace(/ة/g, "ه")
        .replace(/ى/g, "ي")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

// Computed table of one group from counted matches between its
// participants, with the stage's own scoring rules (2/1/0 everywhere in
// the current snapshot, forfeit = forfeitPoints, never the loss point).
const participantsByGroupId = new Map();
for (const participation of participations) {
    const set = participantsByGroupId.get(participation.groupId) ?? new Set();
    set.add(participation.teamId);
    participantsByGroupId.set(participation.groupId, set);
}
const matchesByGroupId = new Map();
for (const match of matches) {
    const list = matchesByGroupId.get(match.groupId) ?? [];
    list.push(match);
    matchesByGroupId.set(match.groupId, list);
}

function computedRows(groupId) {
    const { stage } = contextOf(groupId);
    const rules = stage.scoringRules;
    const participants = participantsByGroupId.get(groupId) ?? new Set();
    const rows = new Map();
    for (const teamId of participants) {
        rows.set(teamId, {
            teamId,
            name: teamById.get(teamId)?.name ?? teamId,
            played: 0,
            won: 0,
            lost: 0,
            forfeits: 0,
            scored: 0,
            conceded: 0,
            points: 0,
        });
    }
    for (const match of matchesByGroupId.get(groupId) ?? []) {
        if (!["finished", "forfeit", "awarded"].includes(match.status)) continue;
        if (match.homeScore === null || match.awayScore === null) continue;
        const home = rows.get(match.homeTeamId);
        const away = rows.get(match.awayTeamId);
        if (!home || !away) continue;
        for (const [row, scored, conceded] of [
            [home, match.homeScore, match.awayScore],
            [away, match.awayScore, match.homeScore],
        ]) {
            row.played += 1;
            row.scored += scored;
            row.conceded += conceded;
            if (scored > conceded) row.won += 1;
            else row.lost += 1;
            if (match.forfeitedByTeamId === row.teamId) row.forfeits += 1;
            if (match.status === "forfeit" || match.forfeitedByTeamId === row.teamId) {
                row.points +=
                    match.forfeitedByTeamId === row.teamId
                        ? rules.forfeitPoints
                        : rules.winPoints;
            } else if (match.status === "awarded") {
                row.points += scored > conceded ? rules.awardedWinPoints : rules.awardedLossPoints;
            } else {
                row.points += scored > conceded ? rules.winPoints : rules.lossPoints;
            }
        }
    }
    for (const row of rows.values()) row.diff = row.scored - row.conceded;
    return [...rows.values()];
}

// Published table -> group mapping, identical to the adapter's: explicit
// groupId, else a heading that is the unique name of one group.
const groupNameCounts = new Map();
for (const group of groups) {
    groupNameCounts.set(group.name, (groupNameCounts.get(group.name) ?? 0) + 1);
}
const groupIdByUniqueName = new Map(
    groups
        .filter((group) => groupNameCounts.get(group.name) === 1)
        .map((group) => [group.name, group.id]),
);

const summary = {
    publishedTables: published.length,
    mapped: 0,
    unmapped: 0,
    exactTables: 0,
    publishedAhead: 0,
    computedAhead: 0,
    samePlayedDifferentNumbers: 0,
    computedEmpty: 0,
    rowsCompared: 0,
    rowsExact: 0,
    rowsUnmatched: 0,
};
const discrepancies = [];

for (const table of published) {
    const groupId =
        table.groupId ??
        (table.heading ? groupIdByUniqueName.get(table.heading) : undefined);
    if (!groupId || !groupById.has(groupId)) {
        summary.unmapped += 1;
        continue;
    }
    summary.mapped += 1;

    const computed = computedRows(groupId);
    const computedByName = new Map();
    for (const row of computed) {
        const key = normalizeName(row.name);
        if (!computedByName.has(key)) computedByName.set(key, row);
    }

    const publishedPlayed = table.rows.reduce((sum, row) => sum + (row.played ?? 0), 0);
    const computedPlayed = computed.reduce((sum, row) => sum + row.played, 0);
    let tableExact = publishedPlayed === computedPlayed;
    let maxAbsDiffDelta = 0;
    let maxAbsPointsDelta = 0;
    const examples = [];

    for (const publishedRow of table.rows) {
        const computedRow = computedByName.get(normalizeName(publishedRow.teamName ?? ""));
        if (!computedRow) {
            summary.rowsUnmatched += 1;
            tableExact = false;
            continue;
        }
        summary.rowsCompared += 1;
        const playedDelta = (publishedRow.played ?? 0) - computedRow.played;
        const pointsDelta = (publishedRow.points ?? 0) - computedRow.points;
        const diffDelta =
            publishedRow.diff === undefined || publishedRow.diff === null
                ? null
                : publishedRow.diff - computedRow.diff;
        if (playedDelta === 0 && pointsDelta === 0 && (diffDelta === null || diffDelta === 0)) {
            summary.rowsExact += 1;
        } else {
            tableExact = false;
            if (diffDelta !== null) {
                maxAbsDiffDelta = Math.max(maxAbsDiffDelta, Math.abs(diffDelta));
            }
            maxAbsPointsDelta = Math.max(maxAbsPointsDelta, Math.abs(pointsDelta));
            if (examples.length < 3) {
                examples.push({
                    team: publishedRow.teamName,
                    published: {
                        played: publishedRow.played,
                        points: publishedRow.points,
                        diff: publishedRow.diff ?? null,
                    },
                    computed: {
                        played: computedRow.played,
                        points: computedRow.points,
                        diff: computedRow.diff,
                    },
                });
            }
        }
    }

    if (computedPlayed === 0 && publishedPlayed > 0) summary.computedEmpty += 1;
    if (tableExact) summary.exactTables += 1;
    else if (publishedPlayed > computedPlayed) summary.publishedAhead += 1;
    else if (computedPlayed > publishedPlayed) summary.computedAhead += 1;
    else summary.samePlayedDifferentNumbers += 1;

    if (!tableExact) {
        const { competition, stage, group } = contextOf(groupId);
        discrepancies.push({
            competition: competition.name,
            stage: stage.name,
            group: group.name,
            groupId,
            publishedPlayed,
            computedPlayed,
            maxAbsDiffDelta,
            maxAbsPointsDelta,
            examples,
        });
    }
}

discrepancies.sort(
    (a, b) =>
        Math.abs(b.publishedPlayed - b.computedPlayed) -
            Math.abs(a.publishedPlayed - a.computedPlayed) ||
        b.maxAbsDiffDelta - a.maxAbsDiffDelta,
);

if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ summary, discrepancies }, null, 2));
} else {
    console.log("Published vs computed standings verification");
    console.log(JSON.stringify(summary, null, 2));
    console.log("\nLargest discrepancies (published played - computed played):");
    for (const item of discrepancies.slice(0, 15)) {
        console.log(
            `- ${item.competition} | ${item.stage} | ${item.group}: ` +
                `published played ${item.publishedPlayed}, computed ${item.computedPlayed}, ` +
                `max |diff delta| ${item.maxAbsDiffDelta}, ` +
                    `max |points delta| ${item.maxAbsPointsDelta}`,
        );
        for (const example of item.examples) {
            console.log(
                `    ${example.team}: published ${JSON.stringify(example.published)} ` +
                    `vs computed ${JSON.stringify(example.computed)}`,
            );
        }
    }
}
