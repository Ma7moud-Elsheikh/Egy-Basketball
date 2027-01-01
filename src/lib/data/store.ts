// In-memory "database" for the public site, built from one Dataset
// (see adapter.ts). Which dataset that is:
//
//   DATA_SOURCE=mock        the mock fixtures, always local (tests and
//                           design work never touch the real database);
//   DATABASE_URL configured the Neon Postgres rows, revalidated every
//                           hour (see db-source.ts);
//   otherwise, or whenever  the imported real data in
//   the database fails      src/data/imported/ — the whole local
//                           snapshot, never a mix, so the build and
//                           previews work with no database at all.
//
// INTERNAL: only files inside src/lib/data may import this module.
// Pages and components must use the public functions exported from
// "@/lib/data", so the source switch never touches the UI.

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
import importedVenuesJson from "@/data/imported/venues.json";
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

/**
 * Display cleanup for imported venue names: glued words from the source
 * («صالة نادي الشمسالجيش», «ملعب دجلةالنادي») and bare English court
 * labels («Court #01») read as broken data. Display only — the stored
 * record is untouched and no identity is invented.
 */
export function cleanVenueName(name: string): string {
    return name
        .replace(/^Court\s*#0?(\d+)$/i, "ملعب رقم $1")
        .replace(/الشمسالجيش/g, "الشمس / الجيش")
        .replace(/دجلةالنادي/g, "دجلة / النادي")
        .trim();
}

import mockSeasonsJson from "@/data/mock/seasons.json";
import mockStagesJson from "@/data/mock/stages.json";
import mockTeamsJson from "@/data/mock/teams.json";
import mockVenuesJson from "@/data/mock/venues.json";
import { hasDatabaseUrl } from "@/db/index";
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
import { loadPublicDatasetCached } from "./db-source";
import { dataSource } from "./source";

// The JSON files are checked by the migration verification (imported) and by
// `npm run validate-data` (mock), so a plain cast is enough here.
function fromJson<T>(data: unknown): T {
    return data as T;
}

const localDataset: Dataset =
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
                  venues: importedVenuesJson,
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
// Store: one dataset plus its indexes and view builders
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

/** The competition/season/stage a group belongs to, resolved once per group. */
export type GroupContext = {
    group: Group;
    stage: Stage;
    season: Season;
    competition: Competition;
};

export type DataAvailability = {
    source: Dataset["source"];
    /** Where this dataset actually came from (database vs local snapshot). */
    origin: "database" | "local";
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

const byTimeThenId =
    <T extends { id: ID }>(time: (item: T) => string) =>
    (a: T, b: T): number =>
        Date.parse(time(a)) - Date.parse(time(b)) || a.id.localeCompare(b.id);

const SCOPE_RANK = { international: 0, national: 1, regional: 2 } as const;

/**
 * Builds the queryable store for one dataset. Everything is a closure
 * over the dataset, so callers may destructure the result freely.
 */
export function buildStore(dataset: Dataset, origin: "database" | "local") {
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
        coachAssignments: rawCoachAssignments,
        newsCategories,
    } = dataset;

    /**
     * PRIVACY: the ONLY roster list the rest of the app can see.
     * Players with `isPublic: false` never leave this module. (A
     * database dataset does not even contain them; see db-rows.ts.)
     */
    const publicRosterAll: readonly RosterEntry[] = dataset.roster.filter(
        (entry) => entry.isPublic,
    );

    // Lookup maps and indexes (thousands of rows: list functions must
    // not rescan every collection for every item)
    const governorateById = indexById(governorates);
    const venueById = indexById(venues);
    const competitionById = indexById(competitions);
    const seasonById = indexById(seasons);
    const stageById = indexById(stages);
    const groupById = indexById(groups);
    const clubById = indexById(clubs);
    const teamById = indexById(teams);
    const newsCategoryById = indexById(newsCategories);

    // Not exported on purpose: a person can only be reached through a
    // public roster entry or a coach assignment, never directly.
    const personById = indexById(dataset.people);

    // Orphan-safe (Stage 3): a roster/coach row whose person, team or
    // season was soft-deleted is dropped here, so a person with no
    // live associations resolves to "not found" instead of a 500 from
    // the view builders' must() lookups.
    const publicRoster: readonly RosterEntry[] = publicRosterAll.filter(
        (entry) =>
            personById.has(entry.personId) &&
            teamById.has(entry.teamId) &&
            seasonById.has(entry.seasonId),
    );
    const coachAssignments = rawCoachAssignments.filter(
        (assignment) =>
            personById.has(assignment.personId) &&
            teamById.has(assignment.teamId) &&
            seasonById.has(assignment.seasonId),
    );

    const seasonsByCompetitionId = groupByKey(seasons, (season) => season.competitionId);
    const stagesBySeasonId = groupByKey(stages, (stage) => stage.seasonId);
    const groupsByStageId = groupByKey(groups, (group) => group.stageId);
    const participationsByGroupId = groupByKey(
        participations,
        (participation) => participation.groupId,
    );
    const participationsByTeamId = groupByKey(
        participations,
        (participation) => participation.teamId,
    );
    const teamsByClubId = groupByKey(teams, (team) => team.clubId);

    /** Returns the item or throws a clear error. Broken references are data bugs. */
    function must<T>(map: ReadonlyMap<ID, T>, id: ID, kind: string): T {
        const item = map.get(id);
        if (!item) {
            throw new Error(`Data error (${dataset.source}): ${kind} "${id}" was not found`);
        }
        return item;
    }

    // Orphan-safe (Stage 3): a group whose stage/season/competition
    // was soft-deleted is simply absent from the context map, and
    // every match listing already skips matches without a context.
    // Throwing here took the WHOLE site down (500) for one broken row.
    const groupContextById: ReadonlyMap<ID, GroupContext> = new Map(
        groups.flatMap((group) => {
            const stage = stageById.get(group.stageId);
            const season = stage ? seasonById.get(stage.seasonId) : undefined;
            const competition = season ? competitionById.get(season.competitionId) : undefined;
            return stage && season && competition
                ? [[group.id, { group, stage, season, competition }] as const]
                : [];
        }),
    );

    // Matches and news (mock dates are relative to today; imported and
    // database dates are fixed)
    let cachedMatches: Match[] | null = null;
    let cachedNews: NewsArticle[] | null = null;

    /** All matches with real dates, sorted by start time (oldest first). */
    async function loadMatches(): Promise<Match[]> {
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
    async function loadNews(): Promise<NewsArticle[]> {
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

    async function loadMatchesByGroupId(): Promise<ReadonlyMap<ID, Match[]>> {
        if (!matchesByGroupIdCache) {
            matchesByGroupIdCache = groupByKey(await loadMatches(), (match) => match.groupId);
        }
        return matchesByGroupIdCache;
    }

    /** Source info for the UI (empty sections hide instead of showing mock data). */
    function availability(): DataAvailability {
        return {
            source: dataset.source,
            origin,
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
                news:
                    dataset.source === "imported"
                        ? dataset.news.length
                        : dataset.newsFixtures.length,
            },
        };
    }

    /**
     * Competitions that have anything to show (a participating team or a
     * recorded match). 17 imported competitions have neither — including
     * the phantom "Egy Basketball" built from two empty source pages
     * (st-119, st-233) — so lists, search, home and the sitemap hide
     * them. Their pages stay reachable by URL and explain the empty state.
     */
    let sitemapIds: ReadonlySet<ID> = new Set();
    const competitionIdsWithContent: ReadonlySet<ID> = (() => {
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
        // A competition added from the dashboard exists only in the
        // database, never in the imported snapshot. It must appear in
        // lists and search immediately, even before it has a season,
        // teams or matches (2026-12-29: Mahmoud's new competition was
        // saved but invisible). The 17 imported empty shells are in
        // the snapshot, so they stay hidden exactly as before.
        // Sitemap eligibility is stricter (see sitemapCompetitionIds):
        // snapshot the content-only set before force-including new
        // dashboard competitions for lists/search.
        sitemapIds = new Set(ids);
        if (origin === "database") {
            const snapshotIds = new Set(localDataset.competitions.map((c) => c.id));
            for (const competition of competitions) {
                if (!snapshotIds.has(competition.id)) ids.add(competition.id);
            }
        }
        return ids;
    })();

    // View builders

    function buildMatchView(match: Match): MatchView {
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
            awaitingResult:
                match.status === "scheduled" &&
                !match.startsAtIsDateOnly &&
                Date.parse(match.startsAt) < Date.now(),
        };
    }

    /**
     * The competition that best identifies a team record among same-named
     * ones: current season first, then senior before youth, then wider scope.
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
        const otherCompetitions =
            new Set(contexts.map((context) => context.competition.id)).size - 1;
        return otherCompetitions > 0
            ? `${best.name} (+${otherCompetitions} بطولة أخرى)`
            : best.name;
    }

    function buildTeamView(team: Team): TeamView {
        return {
            ...team,
            club: team.clubId ? must(clubById, team.clubId, "club") : null,
            contextLabel: teamContextLabel(team.id),
        };
    }

    function buildVenueView(venue: Venue): VenueView {
        return {
            ...venue,
            name: cleanVenueName(venue.name),
            governorate: must(governorateById, venue.governorateId, "governorate"),
        };
    }

    function buildCompetitionView(competition: Competition): CompetitionView {
        const competitionSeasons = seasonsByCompetitionId.get(competition.id) ?? [];
        const season =
            competitionSeasons.find((item) => item.isCurrent) ??
            [...competitionSeasons].sort((a, b) => b.label.localeCompare(a.label))[0];
        return {
            ...competition,
            governorate: competition.governorateId
                ? must(governorateById, competition.governorateId, "governorate")
                : null,
            seasonLabel: season?.label ?? null,
        };
    }

    function buildClubView(club: Club): ClubView {
        return {
            ...club,
            governorate: club.governorateId
                ? must(governorateById, club.governorateId, "governorate")
                : null,
            teams: (teamsByClubId.get(club.id) ?? []).map(buildTeamView),
        };
    }

    function buildNewsView(article: NewsArticle): NewsView {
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

    function buildPlayerView(entry: RosterEntry) {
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

    function buildCoachView(assignment: Dataset["coachAssignments"][number]) {
        return {
            id: assignment.id,
            personId: assignment.personId,
            fullName: must(personById, assignment.personId, "person").fullName,
            role: assignment.role,
            team: must(teamById, assignment.teamId, "team"),
            season: must(seasonById, assignment.seasonId, "season"),
        };
    }

    return {
        origin,
        governorates,
        venues,
        competitions,
        seasons,
        stages,
        groups,
        clubs,
        teams,
        participations,
        coachAssignments: rawCoachAssignments,
        newsCategories,
        publicRoster,
        governorateById,
        venueById,
        competitionById,
        seasonById,
        stageById,
        groupById,
        clubById,
        teamById,
        newsCategoryById,
        seasonsByCompetitionId,
        stagesBySeasonId,
        groupsByStageId,
        participationsByGroupId,
        participationsByTeamId,
        teamsByClubId,
        groupContextById,
        competitionIdsWithContent,
        sitemapCompetitionIds: sitemapIds,
        must,
        loadMatches,
        loadNews,
        loadMatchesByGroupId,
        availability,
        buildMatchView,
        buildTeamView,
        buildVenueView,
        buildCompetitionView,
        buildClubView,
        buildNewsView,
        buildPlayerView,
        buildCoachView,
    };
}

export type Store = ReturnType<typeof buildStore>;

/**
 * The local snapshot store. The public site uses it whenever the
 * database is not configured or not usable; the admin seed reads it
 * explicitly (dashboard wiring is a separate stage).
 */
export const localStore: Store = buildStore(localDataset, "local");

// The last database store built, keyed by the load's timestamp: the
// cached dataset is deserialized per call, but its indexes are built
// once per revalidation, not once per public function call.
let databaseStore: { loadedAt: number; store: Store } | null = null;

/**
 * The store every public data function reads. Database-backed when
 * DATABASE_URL is configured and the load succeeds; the local snapshot
 * otherwise. Never throws for a database problem.
 */
export async function getStore(): Promise<Store> {
    if (dataSource === "mock" || !hasDatabaseUrl()) return localStore;

    const result = await loadPublicDatasetCached();
    if (result.origin === "local") return localStore;

    if (databaseStore?.loadedAt !== result.loadedAt) {
        databaseStore = {
            loadedAt: result.loadedAt,
            store: buildStore(result.dataset, "database"),
        };
    }
    return databaseStore.store;
}

/** Availability of the dataset the public site is actually serving. */
export async function getDataAvailability(): Promise<DataAvailability> {
    return (await getStore()).availability();
}
