// Validates the mock JSON fixtures in src/data/mock and guards the
// imported real data in src/data/imported (batch 5 census budgets).
// Run with: npm run validate-data
//
// It catches broken references, duplicates and impossible match data
// before any page depends on them. It is plain JavaScript on purpose,
// so it runs with Node alone and does not need the app's path aliases.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dataDir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "data", "mock");

// Keep these lists in sync with src/types.
const MATCH_STATUSES = [
    "scheduled", "live", "finished", "postponed", "cancelled",
    "forfeit", "awarded", "appeal_pending",
];
const STAGE_TYPES = ["league", "group_stage", "knockout", "placement", "two_legged", "deciding_match"];
const COMPETITION_SCOPES = ["regional", "national", "international"];
const TIE_BREAKERS = ["league_points", "head_to_head", "wins", "score_diff", "scored", "name"];
const ZONE_KINDS = ["champion", "promotion", "playoff", "relegation"];
const GENDERS = ["female", "male"];
const POSITIONS = [
    "point_guard",
    "shooting_guard",
    "small_forward",
    "power_forward",
    "center",
];
const COACH_ROLES = ["head", "assistant"];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const errors = [];
const warnings = [];
const fail = (message) => errors.push(message);

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

function load(name) {
    try {
        const text = readFileSync(join(dataDir, `${name}.json`), "utf8").replace(/^\uFEFF/, "");
        const data = JSON.parse(text);
        if (!Array.isArray(data)) {
            fail(`${name}.json must contain an array`);
            return [];
        }
        return data;
    } catch (error) {
        fail(`${name}.json: ${error.message}`);
        return [];
    }
}

const names = [
    "governorates",
    "venues",
    "competitions",
    "seasons",
    "stages",
    "groups",
    "clubs",
    "teams",
    "participations",
    "people",
    "roster",
    "coaches",
    "matches",
    "news-categories",
    "news",
];

const data = Object.fromEntries(names.map((name) => [name, load(name)]));
const {
    governorates,
    venues,
    competitions,
    seasons,
    stages,
    groups,
    clubs,
    teams,
    participations,
    people,
    roster,
    coaches,
    matches,
    news,
} = data;
const newsCategories = data["news-categories"];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function uniqueIds(label, items) {
    const seen = new Set();
    for (const item of items) {
        if (typeof item.id !== "string" || item.id === "") {
            fail(`${label}: an entry has a missing or empty id`);
            continue;
        }
        if (seen.has(item.id)) fail(`${label}: duplicate id "${item.id}"`);
        seen.add(item.id);
    }
    return seen;
}

function uniqueField(label, items, field) {
    const seen = new Set();
    for (const item of items) {
        const value = item[field];
        if (typeof value !== "string" || value === "") {
            fail(`${label} "${item.id}": ${field} is missing or empty`);
            continue;
        }
        if (seen.has(value)) fail(`${label}: duplicate ${field} "${value}"`);
        seen.add(value);
    }
}

function requireRef(label, items, field, targets, targetLabel, nullable = false) {
    for (const item of items) {
        const value = item[field];
        if (value === null) {
            if (!nullable) fail(`${label} "${item.id}": ${field} must not be null`);
            continue;
        }
        if (value === undefined) {
            fail(`${label} "${item.id}": ${field} is missing`);
            continue;
        }
        if (!targets.has(value)) {
            fail(`${label} "${item.id}": ${field} "${value}" does not exist in ${targetLabel}`);
        }
    }
}

function requireEnum(label, items, field, allowed) {
    for (const item of items) {
        if (!allowed.includes(item[field])) {
            fail(`${label} "${item.id}": ${field} "${item[field]}" is not one of ${allowed.join(", ")}`);
        }
    }
}

function onlyKeys(label, items, allowed) {
    for (const item of items) {
        for (const key of Object.keys(item)) {
            if (!allowed.includes(key)) fail(`${label} "${item.id}": unexpected field "${key}"`);
        }
    }
}

function uniqueCombo(label, items, fields) {
    const seen = new Set();
    for (const item of items) {
        const key = fields.map((field) => item[field]).join("|");
        if (seen.has(key)) fail(`${label}: duplicate combination of ${fields.join(" + ")} (${key})`);
        seen.add(key);
    }
}

const isInteger = (value) => Number.isInteger(value);

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

const governorateIds = uniqueIds("governorates", governorates);
const venueIds = uniqueIds("venues", venues);
const competitionIds = uniqueIds("competitions", competitions);
const seasonIds = uniqueIds("seasons", seasons);
const stageIds = uniqueIds("stages", stages);
const groupIds = uniqueIds("groups", groups);
const clubIds = uniqueIds("clubs", clubs);
const teamIds = uniqueIds("teams", teams);
uniqueIds("participations", participations);
const personIds = uniqueIds("people", people);
uniqueIds("roster", roster);
uniqueIds("coaches", coaches);
uniqueIds("matches", matches);
const newsCategoryIds = uniqueIds("news-categories", newsCategories);
uniqueIds("news", news);

for (const [label, items] of [
    ["governorates", governorates],
    ["venues", venues],
    ["competitions", competitions],
    ["clubs", clubs],
    ["teams", teams],
    ["news-categories", newsCategories],
    ["news", news],
]) {
    uniqueField(label, items, "slug");
}

// Foreign keys
requireRef("venues", venues, "governorateId", governorateIds, "governorates");
requireRef("competitions", competitions, "governorateId", governorateIds, "governorates", true);
requireRef("clubs", clubs, "governorateId", governorateIds, "governorates", true);
requireRef("stages", stages, "linkedStageId", stageIds, "stages", true);
requireRef("matches", matches, "forfeitedByTeamId", teamIds, "teams", true);
requireRef("news", news, "competitionId", competitionIds, "competitions", true);
requireRef("news", news, "clubId", clubIds, "clubs", true);
requireRef("news", news, "teamId", teamIds, "teams", true);
requireRef("seasons", seasons, "competitionId", competitionIds, "competitions");
requireRef("stages", stages, "seasonId", seasonIds, "seasons");
requireRef("groups", groups, "stageId", stageIds, "stages");
requireRef("teams", teams, "clubId", clubIds, "clubs", true);
requireRef("participations", participations, "groupId", groupIds, "groups");
requireRef("participations", participations, "teamId", teamIds, "teams");
requireRef("roster", roster, "seasonId", seasonIds, "seasons");
requireRef("roster", roster, "teamId", teamIds, "teams");
requireRef("roster", roster, "personId", personIds, "people");
requireRef("coaches", coaches, "seasonId", seasonIds, "seasons");
requireRef("coaches", coaches, "teamId", teamIds, "teams");
requireRef("coaches", coaches, "personId", personIds, "people");
requireRef("matches", matches, "groupId", groupIds, "groups");
requireRef("matches", matches, "homeTeamId", teamIds, "teams");
requireRef("matches", matches, "awayTeamId", teamIds, "teams");
requireRef("matches", matches, "venueId", venueIds, "venues", true);
requireRef("news", news, "categoryId", newsCategoryIds, "news-categories");

// Enums
requireEnum("competitions", competitions, "gender", GENDERS);
requireEnum("competitions", competitions, "scope", COMPETITION_SCOPES);
requireEnum("stages", stages, "type", STAGE_TYPES);
requireEnum("matches", matches, "status", MATCH_STATUSES);
requireEnum("coaches", coaches, "role", COACH_ROLES);
for (const entry of roster) {
    if (entry.position !== null && !POSITIONS.includes(entry.position)) {
        fail(`roster "${entry.id}": position "${entry.position}" is not valid`);
    }
    if (typeof entry.isPublic !== "boolean") fail(`roster "${entry.id}": isPublic must be true or false`);
}

// Competitions: regional ones belong to a governorate; national/international do not.
for (const competition of competitions) {
    const id = `competitions "${competition.id}"`;
    if (competition.scope === "regional" && competition.governorateId === null) {
        fail(`${id}: a regional competition needs a governorateId`);
    }
    if (competition.scope !== "regional" && competition.governorateId !== null) {
        fail(`${id}: a ${competition.scope} competition must have governorateId null`);
    }
    if (competition.ageGroup !== null) {
        if (typeof competition.ageGroup?.code !== "string" || typeof competition.ageGroup?.label !== "string") {
            fail(`${id}: ageGroup must be null (seniors) or { code, label }`);
        }
    }
}

// Stages: full scoring rules, valid tie-breakers, symmetric linked pairs.
for (const stage of stages) {
    const id = `stages "${stage.id}"`;
    for (const key of ["winPoints", "lossPoints", "forfeitPoints", "awardedWinPoints", "awardedLossPoints"]) {
        if (typeof stage.scoringRules?.[key] !== "number") fail(`${id}: scoringRules.${key} must be a number`);
    }
    if (!Array.isArray(stage.tieBreakers) || stage.tieBreakers.length === 0) {
        fail(`${id}: tieBreakers must be a non-empty array`);
    } else {
        for (const item of stage.tieBreakers) {
            if (!TIE_BREAKERS.includes(item)) fail(`${id}: tieBreaker "${item}" is not valid`);
        }
        if (new Set(stage.tieBreakers).size !== stage.tieBreakers.length) {
            fail(`${id}: tieBreakers must not repeat`);
        }
    }
    if (stage.linkedStageId !== null) {
        if (stage.linkedStageId === stage.id) fail(`${id}: a stage cannot link to itself`);
        const other = stages.find((item) => item.id === stage.linkedStageId);
        if (other && other.linkedStageId !== stage.id) {
            fail(`${id}: linked stage "${other.id}" does not link back (linked pairs are symmetric)`);
        }
        if (other && other.seasonId !== stage.seasonId) {
            fail(`${id}: linked stages must belong to the same season`);
        }
    }
}

// Groups: zones are valid non-overlapping rank ranges; notes are strings.
for (const group of groups) {
    const id = `groups "${group.id}"`;
    if (typeof group.isProvisional !== "boolean") fail(`${id}: isProvisional must be true or false`);
    if (!Array.isArray(group.notes) || group.notes.some((note) => typeof note !== "string")) {
        fail(`${id}: notes must be an array of strings`);
    }
    if (!Array.isArray(group.zones)) {
        fail(`${id}: zones must be an array`);
        continue;
    }
    const covered = new Set();
    for (const zone of group.zones) {
        if (!ZONE_KINDS.includes(zone.kind)) fail(`${id}: zone kind "${zone.kind}" is not valid`);
        if (!isInteger(zone.fromRank) || !isInteger(zone.toRank) || zone.fromRank < 1 || zone.toRank < zone.fromRank) {
            fail(`${id}: zone ranks must be integers with 1 <= fromRank <= toRank`);
            continue;
        }
        for (let rank = zone.fromRank; rank <= zone.toRank; rank += 1) {
            if (covered.has(rank)) fail(`${id}: rank ${rank} is in two zones`);
            covered.add(rank);
        }
    }
}

// Privacy guard: people and roster hold only the approved fields.
// Never add photos, birth dates or contact details (many players are minors).
onlyKeys("people", people, ["id", "fullName"]);
onlyKeys("roster", roster, ["id", "seasonId", "teamId", "personId", "jerseyNumber", "position", "isPublic"]);
onlyKeys("coaches", coaches, ["id", "seasonId", "teamId", "personId", "role"]);

// Uniqueness rules
uniqueCombo("participations", participations, ["groupId", "teamId"]);
uniqueCombo("roster", roster, ["seasonId", "teamId", "personId"]);
uniqueCombo("coaches", coaches, ["seasonId", "teamId", "personId"]);

const groupById = new Map(groups.map((group) => [group.id, group]));
const stageById = new Map(stages.map((stage) => [stage.id, stage]));

// A team can appear only once per stage (it cannot be in two groups of the same stage).
const stageTeams = new Map();
const groupTeams = new Map();
const teamSeasons = new Map();
for (const participation of participations) {
    const group = groupById.get(participation.groupId);
    if (!group) continue;
    const stage = stageById.get(group.stageId);

    if (!groupTeams.has(group.id)) groupTeams.set(group.id, new Set());
    groupTeams.get(group.id).add(participation.teamId);

    if (!stageTeams.has(group.stageId)) stageTeams.set(group.stageId, new Set());
    if (stageTeams.get(group.stageId).has(participation.teamId)) {
        fail(`participations: team "${participation.teamId}" is in two groups of stage "${group.stageId}"`);
    }
    stageTeams.get(group.stageId).add(participation.teamId);

    if (stage) {
        if (!teamSeasons.has(participation.teamId)) teamSeasons.set(participation.teamId, new Set());
        teamSeasons.get(participation.teamId).add(stage.seasonId);
    }
}

// Players and coaches belong to teams that actually play in that season.
for (const [label, items] of [
    ["roster", roster],
    ["coaches", coaches],
]) {
    for (const item of items) {
        if (!teamSeasons.get(item.teamId)?.has(item.seasonId)) {
            fail(`${label} "${item.id}": team "${item.teamId}" does not play in season "${item.seasonId}"`);
        }
    }
}

// Jersey numbers are unique inside a team and season.
const jerseys = new Set();
for (const entry of roster) {
    if (entry.jerseyNumber === null) continue;
    if (!isInteger(entry.jerseyNumber) || entry.jerseyNumber < 0 || entry.jerseyNumber > 99) {
        fail(`roster "${entry.id}": jerseyNumber must be an integer from 0 to 99`);
        continue;
    }
    const key = `${entry.seasonId}|${entry.teamId}|${entry.jerseyNumber}`;
    if (jerseys.has(key)) fail(`roster "${entry.id}": jersey number ${entry.jerseyNumber} is used twice in the team`);
    jerseys.add(key);
}

// At most one current season per competition.
const currentSeasons = new Map();
for (const season of seasons) {
    if (season.isCurrent) {
        currentSeasons.set(season.competitionId, (currentSeasons.get(season.competitionId) ?? 0) + 1);
    }
}
for (const [competitionId, count] of currentSeasons) {
    if (count > 1) fail(`seasons: competition "${competitionId}" has ${count} current seasons`);
}

// Venues: coordinates come as a pair and stay in range.
for (const venue of venues) {
    const hasLat = venue.latitude !== null;
    const hasLng = venue.longitude !== null;
    if (hasLat !== hasLng) fail(`venues "${venue.id}": latitude and longitude must both be set or both be null`);
    if (hasLat && (venue.latitude < -90 || venue.latitude > 90)) fail(`venues "${venue.id}": latitude is out of range`);
    if (hasLng && (venue.longitude < -180 || venue.longitude > 180)) fail(`venues "${venue.id}": longitude is out of range`);
}

// Matches
onlyKeys("matches", matches, [
    "id", "groupId", "round", "homeTeamId", "awayTeamId", "venueId", "dayOffset", "time",
    "status", "statusNote", "homeScore", "awayScore", "quarterScores", "period",
    "postponedDayOffset", "postponedTime", "forfeitedByTeamId", "sourceName", "sourceUrl",
]);
for (const match of matches) {
    const id = `matches "${match.id}"`;

    if (match.homeTeamId === match.awayTeamId) fail(`${id}: home and away team are the same`);
    if (!groupTeams.get(match.groupId)?.has(match.homeTeamId)) fail(`${id}: home team is not in group "${match.groupId}"`);
    if (!groupTeams.get(match.groupId)?.has(match.awayTeamId)) fail(`${id}: away team is not in group "${match.groupId}"`);
    if (!isInteger(match.dayOffset)) fail(`${id}: dayOffset must be an integer`);
    if (typeof match.time !== "string" || !TIME_PATTERN.test(match.time)) fail(`${id}: time must look like "HH:mm"`);

    const hasScores = match.homeScore !== null && match.awayScore !== null;
    const noScores = match.homeScore === null && match.awayScore === null;

    if (match.status === "scheduled" || match.status === "postponed" || match.status === "cancelled") {
        if (!noScores) fail(`${id}: a ${match.status} match must not have scores`);
        if (match.period !== null) fail(`${id}: a ${match.status} match must not have a period`);
    }
    if (match.status === "live") {
        if (!hasScores) fail(`${id}: a live match needs both scores`);
        if (!isInteger(match.period) || match.period < 1) fail(`${id}: a live match needs a period of 1 or more`);
    }
    if (["finished", "forfeit", "awarded", "appeal_pending"].includes(match.status)) {
        if (!hasScores) fail(`${id}: a ${match.status} match needs both scores`);
        if (match.period !== null) fail(`${id}: a ${match.status} match must not have a period`);
        if (hasScores && match.homeScore === match.awayScore) {
            fail(`${id}: a decided basketball match cannot end in a tie`);
        }
    }
    if (match.status === "forfeit") {
        if (![match.homeTeamId, match.awayTeamId].includes(match.forfeitedByTeamId)) {
            fail(`${id}: a forfeit match needs forfeitedByTeamId to be one of the two teams`);
        } else if (hasScores) {
            const forfeiterScore = match.forfeitedByTeamId === match.homeTeamId ? match.homeScore : match.awayScore;
            const winnerScore = match.forfeitedByTeamId === match.homeTeamId ? match.awayScore : match.homeScore;
            if (forfeiterScore !== 0 || winnerScore !== 20) {
                fail(`${id}: a forfeit is recorded 20-0 for the winner`);
            }
        }
    } else if (match.status !== "awarded" && match.forfeitedByTeamId !== null) {
        fail(`${id}: forfeitedByTeamId is only set for forfeit (or an awarded match caused by a forfeit)`);
    }
    if ((match.postponedDayOffset === null) !== (match.postponedTime === null)) {
        fail(`${id}: postponedDayOffset and postponedTime must both be set or both be null`);
    }
    if (match.postponedDayOffset !== null) {
        if (match.status !== "postponed") fail(`${id}: only a postponed match has a postponed-to time`);
        if (!isInteger(match.postponedDayOffset)) fail(`${id}: postponedDayOffset must be an integer`);
        if (typeof match.postponedTime !== "string" || !TIME_PATTERN.test(match.postponedTime)) {
            fail(`${id}: postponedTime must look like "HH:mm"`);
        }
    }
    if (match.quarterScores !== null) {
        if (!Array.isArray(match.quarterScores) || match.quarterScores.length === 0) {
            fail(`${id}: quarterScores must be null or a non-empty array`);
        } else if (hasScores && match.status !== "live") {
            const home = match.quarterScores.reduce((sum, q) => sum + q.home, 0);
            const away = match.quarterScores.reduce((sum, q) => sum + q.away, 0);
            if (home !== match.homeScore || away !== match.awayScore) {
                fail(`${id}: quarterScores must add up to the final score`);
            }
        }
    }
    if ((match.sourceName === null) !== (match.sourceUrl === null) && match.sourceUrl !== null) {
        fail(`${id}: a sourceUrl needs a sourceName`);
    }
    if (hasScores) {
        for (const score of [match.homeScore, match.awayScore]) {
            if (!isInteger(score) || score < 0) fail(`${id}: scores must be whole numbers of 0 or more`);
        }
    }
}

// News
onlyKeys("news", news, [
    "id", "slug", "title", "excerpt", "body", "categoryId",
    "competitionId", "clubId", "teamId", "imageUrl",
    "publishedDayOffset", "publishedTime", "sourceName", "sourceUrl",
]);
for (const article of news) {
    const id = `news "${article.id}"`;
    if (!isInteger(article.publishedDayOffset)) fail(`${id}: publishedDayOffset must be an integer`);
    if (typeof article.publishedTime !== "string" || !TIME_PATTERN.test(article.publishedTime)) {
        fail(`${id}: publishedTime must look like "HH:mm"`);
    }
    if ((article.sourceName === null) !== (article.sourceUrl === null)) {
        fail(`${id}: sourceName and sourceUrl must both be set or both be null`);
    }
    if (article.body === null && article.sourceUrl === null) {
        fail(`${id}: an article needs either a body or an external source`);
    }
}

// People referenced by nothing are probably leftovers.
const usedPeople = new Set([...roster, ...coaches].map((item) => item.personId));
for (const person of people) {
    if (!usedPeople.has(person.id)) warnings.push(`people "${person.id}" is not used by any roster or coach entry`);
}

// ---------------------------------------------------------------------------
// Imported real data (src/data/imported) — batch 5 guards.
// The adapter (src/lib/data/adapter.ts) normalizes presentation damage at
// display time; these checks make sure the raw damage never grows past the
// documented census (docs/DATA_CLEANUP_REPORT_2026-12-26.md) and that the
// safe fixes keep covering every damaged record. Budgets are exact counts
// from that census: a new damaged record fails here until it is either
// fixed at the source or the census/report is updated on purpose.
// ---------------------------------------------------------------------------

const importedDir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "data", "imported");

function loadImported(name) {
    try {
        const parsed = JSON.parse(readFileSync(join(importedDir, `${name}.json`), "utf8"));
        if (!Array.isArray(parsed)) {
            fail(`imported/${name}.json must contain an array`);
            return [];
        }
        return parsed;
    } catch (error) {
        fail(`imported/${name}.json: ${error.message}`);
        return [];
    }
}

const imp = {
    governorates: loadImported("governorates"),
    venues: loadImported("venues"),
    competitions: loadImported("competitions"),
    clubs: loadImported("clubs"),
    teams: loadImported("teams"),
    groups: loadImported("groups"),
    matches: loadImported("matches"),
    newsCategories: loadImported("news-categories"),
    news: loadImported("news"),
};

const impIds = {};
for (const [label, items] of Object.entries(imp)) {
    impIds[label] = uniqueIds(`imported/${label}`, items);
}
// Team slugs repeat across competitions on purpose (adapter falls back to id).
for (const label of ["venues", "competitions", "clubs", "news"]) {
    uniqueField(`imported/${label}`, imp[label], "slug");
}
requireRef("imported/clubs", imp.clubs, "governorateId", impIds.governorates, "imported/governorates", true);
requireRef("imported/venues", imp.venues, "governorateId", impIds.governorates, "imported/governorates", true);
requireRef("imported/teams", imp.teams, "clubId", impIds.clubs, "imported/clubs", true);
requireRef("imported/matches", imp.matches, "homeTeamId", impIds.teams, "imported/teams");
requireRef("imported/matches", imp.matches, "awayTeamId", impIds.teams, "imported/teams");
requireRef("imported/matches", imp.matches, "groupId", impIds.groups, "imported/groups");
requireRef("imported/matches", imp.matches, "venueId", impIds.venues, "imported/venues", true);
requireRef("imported/news", imp.news, "categoryId", impIds.newsCategories, "imported/news-categories");

// OCR spelling damage: keep in sync with SPELLING_FIXES in adapter.ts.
const GARBLE_TOKENS = [
    "طالئع", "االهلي", "االهل", "المرصية", "لالتصاالت", "بالتينيوم",
    "االنتاج", "جلنة", "املسابقات", "بت وجيت", "للبت ول",
];
const garbledCount = (items) =>
    items.filter((item) => GARBLE_TOKENS.some((token) => item.name.includes(token))).length;
for (const [label, budget] of [["venues", 23], ["teams", 60], ["clubs", 4]]) {
    const count = garbledCount(imp[label]);
    if (count > budget) {
        fail(
            `imported/${label}: ${count} names carry OCR spelling damage, ` +
                `above the documented census budget of ${budget} (batch 5 report)`,
        );
    }
}

// Known-incomplete data must not silently grow (batch 5 census).
const teamsWithoutClub = imp.teams.filter((team) => !team.clubId).length;
if (teamsWithoutClub > 394) {
    fail(`imported/teams: ${teamsWithoutClub} teams without clubId, above the census count 394`);
}
const clubsWithoutGovernorate = imp.clubs.filter((club) => !club.governorateId).length;
if (clubsWithoutGovernorate > 444) {
    fail(
        `imported/clubs: ${clubsWithoutGovernorate} clubs without governorateId, ` +
            `above the census count 444`,
    );
}

// News: an excerpt shared verbatim across different titles is the batch-5
// pasted-excerpt damage (4 documented groups, regenerated from the body by
// the adapter). A fifth group means new damage the adapter would mask.
const normalizeLoose = (text) =>
    (text ?? "")
        .toLowerCase()
        .replace(/[إأآا]/g, "ا")
        .replace(/ة/g, "ه")
        .replace(/ى/g, "ي")
        .replace(/[ً-ٰٟ]/g, "")
        .replace(/\s+/g, " ")
        .trim();
const titlesByExcerpt = new Map();
for (const article of imp.news) {
    const key = normalizeLoose(article.excerpt);
    const titles = titlesByExcerpt.get(key) ?? new Set();
    titles.add(normalizeLoose(article.title));
    titlesByExcerpt.set(key, titles);
}
const sharedExcerptGroups = [...titlesByExcerpt.values()].filter((titles) => titles.size > 1).length;
if (sharedExcerptGroups > 4) {
    fail(
        `imported/news: ${sharedExcerptGroups} excerpt groups shared across different titles, ` +
            `above the 4 documented in the batch 5 report`,
    );
}

// News categories: an international article must say so in its title, and a
// youth-marker title must not sit in the international category (the two
// batch-5 miscategorizations). Adapter slug fixes cover the known three.
const INTERNATIONAL_MARKERS =
    /([إأا]فريقيا|WBLA|REG|KPA|FBA|CNSS|فيربول|فيروفياريو|كأس العالم|الاتحاد العربي|دولي)/;
const YOUTH_MARKERS = /(تحت \d+|ناشئ|ناشئات|أولاد|بنات)/;
const CATEGORY_FIX_SLUGS = new Set([
    "news-dk-u18-girls-leaders-2026-12-23",
    "news-ebf-players-committee-2026-12-23",
    "news-lebanon-world-cup-2027-qualification",
]);
for (const article of imp.news) {
    if (CATEGORY_FIX_SLUGS.has(article.slug)) continue;
    if (
        article.categoryId === "news-cat-international" &&
        !INTERNATIONAL_MARKERS.test(article.title)
    ) {
        fail(`imported/news "${article.slug}": international category but no international marker in title`);
    }
    if (article.categoryId === "news-cat-international" && YOUTH_MARKERS.test(article.title)) {
        fail(`imported/news "${article.slug}": youth title in the international category`);
    }
}

for (const [label, items] of Object.entries(imp)) {
    console.log(`  imported/${label}: ${items.length}`);
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

for (const name of names) console.log(`  ${name}: ${data[name].length}`);

if (warnings.length > 0) {
    console.log(`\nWarnings (${warnings.length}):`);
    for (const warning of warnings) console.log(`  - ${warning}`);
}

if (errors.length > 0) {
    console.log(`\nFAILED with ${errors.length} error(s):`);
    for (const error of errors) console.log(`  x ${error}`);
    process.exitCode = 1;
} else {
    console.log("\nAll mock + imported data checks passed.");
}
