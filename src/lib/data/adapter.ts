// Adapters from the two on-disk datasets to the domain contract in "@/types".
//
// INTERNAL: only files inside src/lib/data may import this module.
//
// The imported JSON already follows the Phase-1 model, but it carries
// extraction bookkeeping fields (sourcePath, importBatch, ...) and a few
// presentation problems the adapter fixes WITHOUT touching the source files
// or resolving any of the client's data conflicts:
//   - team slugs repeat across competitions (the same club fields a team
//     per competition), so duplicated slugs fall back to the unique team id;
//   - competition names keep the client's SEO suffixes, trimmed for display;
//   - group notes written by the extractor are replaced with a visitor
//     facing note, and a table whose published version covers more played
//     matches than the extracted results is marked provisional;
//   - a match start at exactly midnight means "date only" on the source
//     cards, flagged so the UI never shows a fake 12:00 AM kick-off;
//   - the published venue name is kept as display text (venueName); no
//     venue records are invented for it.
// Players, coaches and venues do not exist in the imported data: those
// collections stay empty and the UI hides their sections (see
// getDataAvailability in store.ts). Nothing is back-filled from the mock.

import type {
    Club,
    CoachAssignment,
    Competition,
    Governorate,
    Group,
    Match,
    NewsArticle,
    NewsCategory,
    Person,
    RosterEntry,
    Season,
    Stage,
    Team,
    TeamParticipation,
    Venue,
} from "@/types";
import type { DataSource } from "./source";

// ---------------------------------------------------------------------------
// Dataset shape shared by both sources
// ---------------------------------------------------------------------------

/** Mock match fixture: dates are relative to "today" (see src/data/mock/README.md). */
export type MatchFixture = Omit<
    Match,
    "startsAt" | "startsAtIsDateOnly" | "venueName" | "updatedAt" | "postponedTo"
> & {
    dayOffset: number;
    time: string;
    /** Relative form of Match.postponedTo in the fixtures. */
    postponedDayOffset: number | null;
    postponedTime: string | null;
};

/** Mock news fixture: the publish date is relative to "today". */
export type NewsFixture = Omit<NewsArticle, "publishedAt"> & {
    publishedDayOffset: number;
    publishedTime: string;
};

export type Dataset = {
    source: DataSource;
    governorates: Governorate[];
    venues: Venue[];
    competitions: Competition[];
    seasons: Season[];
    stages: Stage[];
    groups: Group[];
    clubs: Club[];
    teams: Team[];
    participations: TeamParticipation[];
    people: Person[];
    roster: RosterEntry[];
    coachAssignments: CoachAssignment[];
    newsCategories: NewsCategory[];
    /** Fixed-date matches (imported). Empty for the mock, which uses fixtures. */
    matches: Match[];
    matchFixtures: MatchFixture[];
    /** Fixed-date news, newest first (imported). Empty for the mock. */
    news: NewsArticle[];
    newsFixtures: NewsFixture[];
};

// ---------------------------------------------------------------------------
// Raw imported shapes: the model plus extraction bookkeeping we drop here.
// ---------------------------------------------------------------------------

type RawClub = Club & { sourcePath?: string; alternateNames?: string[]; importBatch?: number };
type RawTeam = Team & { importBatch?: number };
type RawStage = Stage & { sourcePath?: string };
type RawGroup = Group & { sourcePath?: string; sourceGroupHref?: string };
type RawMatch = Omit<Match, "venueName" | "startsAtIsDateOnly"> & {
    venueName?: string | null;
    sourceStagePath?: string;
};

/** One published standings table, kept verbatim by the migration for verification. */
export type PublishedStandingsTable = {
    groupId?: string;
    /** Batch-1 tables carry no groupId; their heading is the group name. */
    heading?: string;
    rows: ReadonlyArray<{ played?: number }>;
};

export type ImportedRaw = {
    governorates: Governorate[];
    competitions: Competition[];
    seasons: Season[];
    stages: RawStage[];
    groups: RawGroup[];
    clubs: RawClub[];
    teams: RawTeam[];
    participations: TeamParticipation[];
    matches: RawMatch[];
    newsCategories: NewsCategory[];
    news: NewsArticle[];
    publishedStandings: PublishedStandingsTable[];
};

export type MockRaw = {
    governorates: Governorate[];
    venues: Venue[];
    competitions: Competition[];
    seasons: Season[];
    stages: Stage[];
    groups: Group[];
    clubs: Club[];
    teams: Team[];
    participations: TeamParticipation[];
    people: Person[];
    roster: RosterEntry[];
    coachAssignments: CoachAssignment[];
    newsCategories: NewsCategory[];
    matchFixtures: MatchFixture[];
    newsFixtures: NewsFixture[];
};

// ---------------------------------------------------------------------------
// Presentation fixes (display only; source files are never modified)
// ---------------------------------------------------------------------------

const SEO_SUFFIXES = [" — النتائج والترتيب", " - النتائج والترتيب"] as const;
const SEO_PREFIXES = ["ترتيب مجموعات "] as const;

/** Trims the client's page-title wording from a competition name for display. */
export function cleanCompetitionName(name: string): string {
    let cleaned = name.trim();
    for (const suffix of SEO_SUFFIXES) {
        if (cleaned.endsWith(suffix)) cleaned = cleaned.slice(0, -suffix.length).trim();
    }
    for (const prefix of SEO_PREFIXES) {
        if (cleaned.startsWith(prefix)) cleaned = cleaned.slice(prefix.length).trim();
    }
    return cleaned || name;
}

/**
 * Team slugs must be unique (they are URLs), but the imported data repeats
 * the source slug for every competition a club plays in. Duplicated slugs
 * fall back to the team id, which is already unique.
 */
export function withUniqueTeamSlugs(teams: readonly Team[]): Team[] {
    const counts = new Map<string, number>();
    for (const team of teams) counts.set(team.slug, (counts.get(team.slug) ?? 0) + 1);

    const used = new Set<string>();
    return teams.map((team) => {
        let slug = (counts.get(team.slug) ?? 0) > 1 ? team.id : team.slug;
        if (used.has(slug)) slug = team.id;
        used.add(slug);
        return slug === team.slug ? team : { ...team, slug };
    });
}

const EXTRACTION_NOTE = "وقت الاستخراج";
const INCOMPLETE_TABLE_NOTE =
    "جدول مؤقت: محسوب من النتائج المسجلة حتى الآن، وقد لا يشمل كل مباريات الجولات السابقة.";
const RECORDED_TABLE_NOTE = "جدول محسوب من النتائج المسجلة حتى الآن.";

const COUNTED_STATUSES: ReadonlySet<Match["status"]> = new Set([
    "finished",
    "forfeit",
    "awarded",
]);

/**
 * Replaces extractor notes with visitor-facing ones and marks a group
 * provisional when its published table covers more played matches than the
 * extracted results (the computed table is then knowingly incomplete), or
 * when a result is under appeal.
 */
function adaptGroups(
    groups: readonly RawGroup[],
    matches: readonly RawMatch[],
    publishedStandings: readonly PublishedStandingsTable[],
): Group[] {
    const countedByGroup = new Map<string, number>();
    const appealGroups = new Set<string>();
    for (const match of matches) {
        if (COUNTED_STATUSES.has(match.status) && match.homeScore !== null) {
            countedByGroup.set(match.groupId, (countedByGroup.get(match.groupId) ?? 0) + 1);
        }
        if (match.status === "appeal_pending") appealGroups.add(match.groupId);
    }

    const publishedPlayedByGroup = new Map<string, number>();
    const groupsByUniqueName = new Map<string, string>();
    const nameCounts = new Map<string, number>();
    for (const group of groups) {
        nameCounts.set(group.name, (nameCounts.get(group.name) ?? 0) + 1);
    }
    for (const group of groups) {
        if (nameCounts.get(group.name) === 1) groupsByUniqueName.set(group.name, group.id);
    }
    for (const table of publishedStandings) {
        const groupId =
            table.groupId ??
            (table.heading ? groupsByUniqueName.get(table.heading) : undefined);
        if (!groupId) continue;
        const played = table.rows.reduce((sum, row) => sum + (row.played ?? 0), 0);
        publishedPlayedByGroup.set(groupId, played);
    }

    return groups.map((group) => {
        const notes = group.notes.filter((note) => !note.includes(EXTRACTION_NOTE));
        const hadExtractionNote = notes.length !== group.notes.length;
        const publishedPlayed = publishedPlayedByGroup.get(group.id);
        const counted = countedByGroup.get(group.id) ?? 0;
        const incomplete =
            publishedPlayed !== undefined && publishedPlayed > counted * 2;

        if (incomplete && !notes.includes(INCOMPLETE_TABLE_NOTE)) {
            notes.push(INCOMPLETE_TABLE_NOTE);
        } else if (hadExtractionNote && counted > 0 && !notes.includes(RECORDED_TABLE_NOTE)) {
            notes.push(RECORDED_TABLE_NOTE);
        }

        return {
            id: group.id,
            stageId: group.stageId,
            name: group.name,
            order: group.order,
            zones: group.zones,
            isProvisional: group.isProvisional || incomplete || appealGroups.has(group.id),
            notes,
        };
    });
}

function adaptImportedMatch(match: RawMatch): Match {
    return {
        id: match.id,
        groupId: match.groupId,
        round: match.round,
        homeTeamId: match.homeTeamId,
        awayTeamId: match.awayTeamId,
        venueId: match.venueId,
        venueName: match.venueId ? null : (match.venueName ?? null),
        startsAt: match.startsAt,
        // Source cards are date-only for these: midnight is a placeholder.
        startsAtIsDateOnly: match.startsAt.slice(11, 19) === "00:00:00",
        status: match.status,
        statusNote: match.statusNote,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        quarterScores: match.quarterScores,
        period: match.period,
        postponedTo: match.postponedTo,
        forfeitedByTeamId: match.forfeitedByTeamId,
        sourceName: match.sourceName,
        sourceUrl: match.sourceUrl,
        updatedAt: match.updatedAt,
    };
}

const byStartsAtThenId = (a: Match, b: Match): number =>
    Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id);

const byPublishedAtDescThenId = (a: NewsArticle, b: NewsArticle): number =>
    Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id);

export function adaptImportedData(raw: ImportedRaw): Dataset {
    return {
        source: "imported",
        governorates: raw.governorates,
        // No venue, player or coach records were imported. They stay empty:
        // the UI hides those sections instead of mixing in mock data.
        venues: [],
        competitions: raw.competitions.map((competition) => ({
            ...competition,
            name: cleanCompetitionName(competition.name),
        })),
        seasons: raw.seasons,
        stages: raw.stages.map((stage) => ({
            id: stage.id,
            seasonId: stage.seasonId,
            name: stage.name,
            type: stage.type,
            order: stage.order,
            scoringRules: stage.scoringRules,
            tieBreakers: stage.tieBreakers,
            linkedStageId: stage.linkedStageId,
        })),
        groups: adaptGroups(raw.groups, raw.matches, raw.publishedStandings),
        clubs: raw.clubs.map((club) => ({
            id: club.id,
            slug: club.slug,
            name: club.name,
            nameEn: club.nameEn,
            governorateId: club.governorateId,
            city: club.city,
            description: club.description,
            logoUrl: club.logoUrl,
        })),
        teams: withUniqueTeamSlugs(
            raw.teams.map((team) => ({
                id: team.id,
                slug: team.slug,
                name: team.name,
                nameEn: team.nameEn,
                shortName: team.shortName,
                clubId: team.clubId,
                country: team.country,
                squadLabel: team.squadLabel,
                logoUrl: team.logoUrl,
            })),
        ),
        participations: raw.participations,
        people: [],
        roster: [],
        coachAssignments: [],
        newsCategories: raw.newsCategories,
        matches: raw.matches.map(adaptImportedMatch).sort(byStartsAtThenId),
        matchFixtures: [],
        // News images are references to the client's site only: they are not
        // re-hosted or hot-linked in the demo, so cards use the designed
        // placeholder and the article links to the original.
        news: raw.news
            .map((article) => ({ ...article, imageUrl: null }))
            .sort(byPublishedAtDescThenId),
        newsFixtures: [],
    };
}

export function adaptMockData(raw: MockRaw): Dataset {
    return {
        source: "mock",
        governorates: raw.governorates,
        venues: raw.venues,
        competitions: raw.competitions,
        seasons: raw.seasons,
        stages: raw.stages,
        groups: raw.groups,
        clubs: raw.clubs,
        teams: withUniqueTeamSlugs(raw.teams),
        participations: raw.participations,
        people: raw.people,
        roster: raw.roster,
        coachAssignments: raw.coachAssignments,
        newsCategories: raw.newsCategories,
        matches: [],
        matchFixtures: raw.matchFixtures,
        news: [],
        newsFixtures: raw.newsFixtures,
    };
}
