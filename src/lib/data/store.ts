// In-memory "database" built from the selected dataset (see source.ts):
// the imported real data by default, or the mock fixtures with
// DATA_SOURCE=mock. The two are never mixed.
//
// INTERNAL: only files inside src/lib/data may import this module.
// Pages and components must use the public functions exported from "@/lib/data",
// so replacing this with a real backend never touches the UI.

import importedClubsJson from "@/data/imported/clubs.json";
import importedCompetitionsJson from "@/data/imported/competitions.json";
import importedGovernoratesJson from "@/data/imported/governorates.json";
import importedGroupsJson from "@/data/imported/groups.json";
import importedMatchesJson from "@/data/imported/matches.json";
import importedNewsCategoriesJson from "@/data/imported/news-categories.json";
import importedNewsJson from "@/data/imported/news.json";
import importedParticipationsJson from "@/data/imported/participations.json";
import importedPublishedStandingsJson from "@/data/imported/published-standings.json";
import importedSeasonsJson from "@/data/imported/seasons.json";
import importedStagesJson from "@/data/imported/stages.json";
import importedTeamsJson from "@/data/imported/teams.json";
import mockClubsJson from "@/data/mock/clubs.json";
import mockCoachesJson from "@/data/mock/coaches.json";
import mockCompetitionsJson from "@/data/mock/competitions.json";
import mockGovernoratesJson from "@/data/mock/governorates.json";
import mockGroupsJson from "@/data/mock/groups.json";
import mockMatchesJson from "@/data/mock/matches.json";
import mockNewsCategoriesJson from "@/data/mock/news-categories.json";
import mockNewsJson from "@/data/mock/news.json";
import mockParticipationsJson from "@/data/mock/participations.json";
import mockPeopleJson from "@/data/mock/people.json";
import mockRosterJson from "@/data/mock/roster.json";
import mockSeasonsJson from "@/data/mock/seasons.json";
import mockStagesJson from "@/data/mock/stages.json";
import mockTeamsJson from "@/data/mock/teams.json";
import mockVenuesJson from "@/data/mock/venues.json";
import { getNow, relativeToCairoISO } from "@/lib/time";
import type {
    Club,
    ClubView,
    Competition,
    CompetitionView,
    Group,
    ID,
    Match,
    MatchView,
    NewsArticle,
    NewsView,
    RosterEntry,
    Season,
    Stage,
    Team,
    TeamView,
    Venue,
    VenueView,
} from "@/types";
import {
    adaptImportedData,
    adaptMockData,
    type Dataset,
    type ImportedRaw,
    type MockRaw,
} from "./adapter";
import { dataSource } from "./source";

// The JSON files are checked by the migration verification (imported) and by
// `npm run validate-data` (mock), so a plain cast is enough here.
function fromJson<T>(data: unknown): T {
    return data as T;
}

const dataset: Dataset =
    dataSource === "mock"
        ? adaptMockData(
              fromJson<MockRaw>({
                  governorates: mockGovernoratesJson,
                  venues: mockVenuesJson,
                  competitions: mockCompetitionsJson,
                  seasons: mockSeasonsJson,
                  stages: mockStagesJson,
                  groups: mockGroupsJson,
                  clubs: mockClubsJson,
                  teams: mockTeamsJson,
                  participations: mockParticipationsJson,
                  people: mockPeopleJson,
                  roster: mockRosterJson,
                  coachAssignments: mockCoachesJson,
                  newsCategories: mockNewsCategoriesJson,
                  matchFixtures: mockMatchesJson,
                  newsFixtures: mockNewsJson,
              }),
          )
        : adaptImportedData(
              fromJson<ImportedRaw>({
                  governorates: importedGovernoratesJson,
                  competitions: importedCompetitionsJson,
                  seasons: importedSeasonsJson,
                  stages: importedStagesJson,
                  groups: importedGroupsJson,
                  clubs: importedClubsJson,
                  teams: importedTeamsJson,
                  participations: importedParticipationsJson,
                  matches: importedMatchesJson,
                  newsCategories: importedNewsCategoriesJson,
                  news: importedNewsJson,
                  publishedStandings: importedPublishedStandingsJson,
              }),
          );

// ---------------------------------------------------------------------------
// Raw collections
// ---------------------------------------------------------------------------

export const governorates = dataset.governorates;
export const venues = dataset.venues;
export const competitions = dataset.competitions;
export const seasons = dataset.seasons;
export const stages = dataset.stages;
export const groups = dataset.groups;
export const clubs = dataset.clubs;
export const teams = dataset.teams;
export const participations = dataset.participations;
export const coachAssignments = dataset.coachAssignments;
export const newsCategories = dataset.newsCategories;

const people = dataset.people;

/**
 * PRIVACY: the ONLY roster list the rest of the app can see.
 * Players with `isPublic: false` never leave this module.
 */
export const publicRoster: readonly RosterEntry[] = dataset.roster.filter(
    (entry) => entry.isPublic,
);

// ---------------------------------------------------------------------------
// Lookup maps and indexes (the imported data has thousands of rows, so list
// functions must not rescan every collection for every item)
// ---------------------------------------------------------------------------

function indexById<T extends { id: ID }>(items: readonly T[]): ReadonlyMap<ID, T> {
    return new Map(items.map((item) => [item.id, item]));
}

function groupByKey<T>(items: readonly T[], key: (item: T) => ID | null): ReadonlyMap<ID, T[]> {
    const map = new Map<ID, T[]>();
    for (const item of items) {
        const value = key(item);
        if (value === null) continue;
        const list = map.get(value);
        if (list) list.push(item);
        else map.set(value, [item]);
    }
    return map;
}

export const governorateById = indexById(governorates);
export const venueById = indexById(venues);
export const competitionById = indexById(competitions);
export const seasonById = indexById(seasons);
export const stageById = indexById(stages);
export const groupById = indexById(groups);
export const clubById = indexById(clubs);
export const teamById = indexById(teams);
export const newsCategoryById = indexById(newsCategories);

// Not exported on purpose: a person can only be reached through a public roster entry
// or a coach assignment, never directly.
const personById = indexById(people);

export const seasonsByCompetitionId = groupByKey(seasons, (season) => season.competitionId);
export const stagesBySeasonId = groupByKey(stages, (stage) => stage.seasonId);
export const groupsByStageId = groupByKey(groups, (group) => group.stageId);
export const participationsByGroupId = groupByKey(
    participations,
    (participation) => participation.groupId,
);
export const participationsByTeamId = groupByKey(
    participations,
    (participation) => participation.teamId,
);
export const teamsByClubId = groupByKey(teams, (team) => team.clubId);

/** The competition/season/stage a group belongs to, resolved once per group. */
export type GroupContext = {
    group: Group;
    stage: Stage;
    season: Season;
    competition: Competition;
};

export const groupContextById: ReadonlyMap<ID, GroupContext> = new Map(
    groups.map((group) => {
        const stage = must(stageById, group.stageId, "stage");
        const season = must(seasonById, stage.seasonId, "season");
        const competition = must(competitionById, season.competitionId, "competition");
        return [group.id, { group, stage, season, competition }] as const;
    }),
);

/** Returns the item or throws a clear error. Broken references are data bugs. */
export function must<T>(map: ReadonlyMap<ID, T>, id: ID, kind: string): T {
    const item = map.get(id);
    if (!item) {
        throw new Error(`Data error (${dataset.source}): ${kind} "${id}" was not found`);
    }
    return item;
}

// ---------------------------------------------------------------------------
// Matches and news (mock dates are relative to today; imported dates are fixed)
// ---------------------------------------------------------------------------

const byTimeThenId = <T extends { id: ID }>(time: (item: T) => string) =>
    (a: T, b: T): number => Date.parse(time(a)) - Date.parse(time(b)) || a.id.localeCompare(b.id);

let cachedMatches: Match[] | null = null;
let cachedNews: NewsArticle[] | null = null;

/** All matches with real dates, sorted by start time (oldest first). */
export async function loadMatches(): Promise<Match[]> {
    if (dataset.source === "imported") return dataset.matches;
    if (cachedMatches) return cachedMatches;

    const now = await getNow();
    const updatedAt = now.toISOString();

    cachedMatches = dataset.matchFixtures
        .map(({ dayOffset, time, postponedDayOffset, postponedTime, ...rest }): Match => ({
            ...rest,
            venueName: null,
            startsAt: relativeToCairoISO(now, dayOffset, time),
            startsAtIsDateOnly: false,
            postponedTo:
                postponedDayOffset !== null && postponedTime !== null
                    ? relativeToCairoISO(now, postponedDayOffset, postponedTime)
                    : null,
            updatedAt,
        }))
        .sort(byTimeThenId((match) => match.startsAt));
    return cachedMatches;
}

/** All news articles with real dates, sorted by publish time (newest first). */
export async function loadNews(): Promise<NewsArticle[]> {
    if (dataset.source === "imported") return dataset.news;
    if (cachedNews) return cachedNews;

    const now = await getNow();

    cachedNews = dataset.newsFixtures
        .map(({ publishedDayOffset, publishedTime, ...rest }): NewsArticle => ({
            ...rest,
            publishedAt: relativeToCairoISO(now, publishedDayOffset, publishedTime),
        }))
        .sort(byTimeThenId((article) => article.publishedAt))
        .reverse();
    return cachedNews;
}

/** Matches grouped by group id, built once (standings must not rescan all matches). */
let matchesByGroupIdCache: ReadonlyMap<ID, Match[]> | null = null;

export async function loadMatchesByGroupId(): Promise<ReadonlyMap<ID, Match[]>> {
    if (!matchesByGroupIdCache) {
        matchesByGroupIdCache = groupByKey(await loadMatches(), (match) => match.groupId);
    }
    return matchesByGroupIdCache;
}

// ---------------------------------------------------------------------------
// Source info for the UI (empty sections hide instead of showing mock data)
// ---------------------------------------------------------------------------

export type DataAvailability = {
    source: Dataset["source"];
    hasPlayers: boolean;
    hasCoaches: boolean;
    hasVenues: boolean;
    counts: {
        competitions: number;
        teams: number;
        clubs: number;
        matches: number;
        news: number;
    };
};

export function getDataAvailability(): DataAvailability {
    return {
        source: dataset.source,
        hasPlayers: publicRoster.length > 0,
        hasCoaches: coachAssignments.length > 0,
        hasVenues: venues.length > 0,
        counts: {
            competitions: competitions.length,
            teams: teams.length,
            clubs: clubs.length,
            matches:
                dataset.source === "imported"
                    ? dataset.matches.length
                    : dataset.matchFixtures.length,
            news: dataset.source === "imported" ? dataset.news.length : dataset.newsFixtures.length,
        },
    };
}

// ---------------------------------------------------------------------------
// View builders
// ---------------------------------------------------------------------------

export function buildMatchView(match: Match): MatchView {
    const context = must(groupContextById, match.groupId, "group");

    return {
        ...match,
        homeTeam: must(teamById, match.homeTeamId, "team"),
        awayTeam: must(teamById, match.awayTeamId, "team"),
        venue: match.venueId ? must(venueById, match.venueId, "venue") : null,
        group: context.group,
        stage: context.stage,
        season: context.season,
        competition: context.competition,
    };
}

/**
 * Competitions that have anything to show (a participating team or a
 * recorded match). 17 imported competitions have neither — including the
 * phantom "Egy Basketball" built from two empty source pages (st-119,
 * st-233) — so lists, search, home and the sitemap hide them. Their pages
 * stay reachable by URL and explain the empty state.
 */
export const competitionIdsWithContent: ReadonlySet<ID> = (() => {
    const ids = new Set<ID>();
    for (const [groupId, context] of groupContextById) {
        if ((participationsByGroupId.get(groupId) ?? []).length > 0) {
            ids.add(context.competition.id);
        }
    }
    for (const match of dataset.matches) {
        const context = groupContextById.get(match.groupId);
        if (context) ids.add(context.competition.id);
    }
    for (const fixture of dataset.matchFixtures) {
        const context = groupContextById.get(fixture.groupId);
        if (context) ids.add(context.competition.id);
    }
    return ids;
})();

const SCOPE_RANK = { international: 0, national: 1, regional: 2 } as const;

/**
 * The competition that best identifies a team record among same-named ones:
 * current season first, then senior before youth, then wider scope.
 */
function teamContextLabel(teamId: ID): string | null {
    const contexts = (participationsByTeamId.get(teamId) ?? [])
        .map((participation) => groupContextById.get(participation.groupId))
        .filter((context) => context !== undefined);
    if (contexts.length === 0) return null;

    const sorted = [...contexts].sort(
        (a, b) =>
            Number(b.season.isCurrent) - Number(a.season.isCurrent) ||
            Number(a.competition.ageGroup !== null) - Number(b.competition.ageGroup !== null) ||
            SCOPE_RANK[a.competition.scope] - SCOPE_RANK[b.competition.scope] ||
            a.competition.name.localeCompare(b.competition.name, "ar", { numeric: true }),
    );
    const best = sorted[0].competition;
    const otherCompetitions = new Set(
        contexts.map((context) => context.competition.id),
    ).size - 1;
    return otherCompetitions > 0
        ? `${best.name} (+${otherCompetitions} بطولة أخرى)`
        : best.name;
}

export function buildTeamView(team: Team): TeamView {
    return {
        ...team,
        club: team.clubId ? must(clubById, team.clubId, "club") : null,
        contextLabel: teamContextLabel(team.id),
    };
}

export function buildVenueView(venue: Venue): VenueView {
    return { ...venue, governorate: must(governorateById, venue.governorateId, "governorate") };
}

export function buildCompetitionView(competition: Competition): CompetitionView {
    return {
        ...competition,
        governorate: competition.governorateId
            ? must(governorateById, competition.governorateId, "governorate")
            : null,
    };
}

export function buildClubView(club: Club): ClubView {
    return {
        ...club,
        governorate: club.governorateId
            ? must(governorateById, club.governorateId, "governorate")
            : null,
        teams: (teamsByClubId.get(club.id) ?? []).map(buildTeamView),
    };
}

export function buildNewsView(article: NewsArticle): NewsView {
    return {
        ...article,
        category: must(newsCategoryById, article.categoryId, "news category"),
        competition: article.competitionId
            ? must(competitionById, article.competitionId, "competition")
            : null,
        club: article.clubId ? must(clubById, article.clubId, "club") : null,
        team: article.teamId ? must(teamById, article.teamId, "team") : null,
    };
}

export function buildPlayerView(entry: RosterEntry) {
    return {
        id: entry.id,
        personId: entry.personId,
        fullName: must(personById, entry.personId, "person").fullName,
        jerseyNumber: entry.jerseyNumber,
        position: entry.position,
        team: must(teamById, entry.teamId, "team"),
        season: must(seasonById, entry.seasonId, "season"),
    };
}

export function buildCoachView(assignment: Dataset["coachAssignments"][number]) {
    return {
        id: assignment.id,
        personId: assignment.personId,
        fullName: must(personById, assignment.personId, "person").fullName,
        role: assignment.role,
        team: must(teamById, assignment.teamId, "team"),
        season: must(seasonById, assignment.seasonId, "season"),
    };
}
