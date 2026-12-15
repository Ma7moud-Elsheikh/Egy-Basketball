// In-memory "database" built from the mock JSON fixtures.
//
// INTERNAL: only files inside src/lib/data may import this module.
// Pages and components must use the public functions exported from "@/lib/data",
// so replacing the mock data with a real backend never touches the UI.

import clubsJson from "@/data/mock/clubs.json";
import coachesJson from "@/data/mock/coaches.json";
import competitionsJson from "@/data/mock/competitions.json";
import governoratesJson from "@/data/mock/governorates.json";
import groupsJson from "@/data/mock/groups.json";
import matchesJson from "@/data/mock/matches.json";
import newsCategoriesJson from "@/data/mock/news-categories.json";
import newsJson from "@/data/mock/news.json";
import participationsJson from "@/data/mock/participations.json";
import peopleJson from "@/data/mock/people.json";
import rosterJson from "@/data/mock/roster.json";
import seasonsJson from "@/data/mock/seasons.json";
import stagesJson from "@/data/mock/stages.json";
import teamsJson from "@/data/mock/teams.json";
import venuesJson from "@/data/mock/venues.json";
import { getNow, relativeToCairoISO } from "@/lib/time";
import type {
    Club,
    ClubView,
    CoachAssignment,
    CoachView,
    Competition,
    CompetitionView,
    Governorate,
    Group,
    ID,
    Match,
    MatchView,
    NewsArticle,
    NewsCategory,
    NewsView,
    Person,
    PlayerView,
    RosterEntry,
    Season,
    Stage,
    Team,
    TeamParticipation,
    TeamView,
    Venue,
    VenueView,
} from "@/types";

// ---------------------------------------------------------------------------
// Fixture-only shapes. Dates are relative to "today" (see src/data/mock/README.md).
// ---------------------------------------------------------------------------

type MatchFixture = Omit<Match, "startsAt" | "updatedAt" | "postponedTo"> & {
    dayOffset: number;
    time: string;
    /** Relative form of Match.postponedTo in the fixtures. */
    postponedDayOffset: number | null;
    postponedTime: string | null;
};

type NewsFixture = Omit<NewsArticle, "publishedAt"> & {
    publishedDayOffset: number;
    publishedTime: string;
};

// The JSON files are checked by `npm run validate-data`, so a plain cast is enough here.
function fromJson<T>(data: unknown): T {
    return data as T;
}

// ---------------------------------------------------------------------------
// Raw collections
// ---------------------------------------------------------------------------

export const governorates = fromJson<Governorate[]>(governoratesJson);
export const venues = fromJson<Venue[]>(venuesJson);
export const competitions = fromJson<Competition[]>(competitionsJson);
export const seasons = fromJson<Season[]>(seasonsJson);
export const stages = fromJson<Stage[]>(stagesJson);
export const groups = fromJson<Group[]>(groupsJson);
export const clubs = fromJson<Club[]>(clubsJson);
export const teams = fromJson<Team[]>(teamsJson);
export const participations = fromJson<TeamParticipation[]>(participationsJson);
export const coachAssignments = fromJson<CoachAssignment[]>(coachesJson);
export const newsCategories = fromJson<NewsCategory[]>(newsCategoriesJson);

const people = fromJson<Person[]>(peopleJson);
const allRoster = fromJson<RosterEntry[]>(rosterJson);
const matchFixtures = fromJson<MatchFixture[]>(matchesJson);
const newsFixtures = fromJson<NewsFixture[]>(newsJson);

/**
 * PRIVACY: the ONLY roster list the rest of the app can see.
 * Players with `isPublic: false` never leave this module.
 */
export const publicRoster: readonly RosterEntry[] = allRoster.filter((entry) => entry.isPublic);

// ---------------------------------------------------------------------------
// Lookup maps
// ---------------------------------------------------------------------------

function indexById<T extends { id: ID }>(items: readonly T[]): ReadonlyMap<ID, T> {
    return new Map(items.map((item) => [item.id, item]));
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

/** Returns the item or throws a clear error. Broken references are bugs in the fixtures. */
export function must<T>(map: ReadonlyMap<ID, T>, id: ID, kind: string): T {
    const item = map.get(id);
    if (!item) {
        throw new Error(`Mock data error: ${kind} "${id}" was not found`);
    }
    return item;
}

// ---------------------------------------------------------------------------
// Time-dependent collections (matches and news)
// ---------------------------------------------------------------------------

const byTimeThenId = <T extends { id: ID }>(time: (item: T) => string) =>
    (a: T, b: T): number => Date.parse(time(a)) - Date.parse(time(b)) || a.id.localeCompare(b.id);

/** All matches with real dates, sorted by start time (oldest first). */
export async function loadMatches(): Promise<Match[]> {
    const now = await getNow();
    const updatedAt = now.toISOString();

    return matchFixtures
        .map(({ dayOffset, time, postponedDayOffset, postponedTime, ...rest }): Match => ({
            ...rest,
            startsAt: relativeToCairoISO(now, dayOffset, time),
            postponedTo:
                postponedDayOffset !== null && postponedTime !== null
                    ? relativeToCairoISO(now, postponedDayOffset, postponedTime)
                    : null,
            updatedAt,
        }))
        .sort(byTimeThenId((match) => match.startsAt));
}

/** All news articles with real dates, sorted by publish time (newest first). */
export async function loadNews(): Promise<NewsArticle[]> {
    const now = await getNow();

    return newsFixtures
        .map(({ publishedDayOffset, publishedTime, ...rest }): NewsArticle => ({
            ...rest,
            publishedAt: relativeToCairoISO(now, publishedDayOffset, publishedTime),
        }))
        .sort(byTimeThenId((article) => article.publishedAt))
        .reverse();
}

// ---------------------------------------------------------------------------
// View builders
// ---------------------------------------------------------------------------

export function buildMatchView(match: Match): MatchView {
    const group = must(groupById, match.groupId, "group");
    const stage = must(stageById, group.stageId, "stage");
    const season = must(seasonById, stage.seasonId, "season");
    const competition = must(competitionById, season.competitionId, "competition");

    return {
        ...match,
        homeTeam: must(teamById, match.homeTeamId, "team"),
        awayTeam: must(teamById, match.awayTeamId, "team"),
        venue: match.venueId ? must(venueById, match.venueId, "venue") : null,
        group,
        stage,
        season,
        competition,
    };
}

export function buildTeamView(team: Team): TeamView {
    return { ...team, club: team.clubId ? must(clubById, team.clubId, "club") : null };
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
        teams: teams.filter((team) => team.clubId === club.id).map(buildTeamView),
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

export function buildPlayerView(entry: RosterEntry): PlayerView {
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

export function buildCoachView(assignment: CoachAssignment): CoachView {
    return {
        id: assignment.id,
        personId: assignment.personId,
        fullName: must(personById, assignment.personId, "person").fullName,
        role: assignment.role,
        team: must(teamById, assignment.teamId, "team"),
        season: must(seasonById, assignment.seasonId, "season"),
    };
}
