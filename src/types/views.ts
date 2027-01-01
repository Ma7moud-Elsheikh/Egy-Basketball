import type { ID } from "./common";
import type { Competition, Group, Season, Stage } from "./competition";
import type { FormResult, Match, ResultStreak, StandingRow } from "./match";
import type { NewsArticle, NewsCategory } from "./news";
import type { Club, CoachRole, PlayerPosition, Team } from "./team";
import type { Governorate, Venue } from "./venue";

// View types: ready-to-render shapes built from the raw contract types.
// Pages and components should consume these, never the raw collections.

export type MatchView = Match & {
    homeTeam: Team;
    awayTeam: Team;
    venue: Venue | null;
    group: Group;
    stage: Stage;
    season: Season;
    competition: Competition;
    /** Scheduled but kick-off already passed: awaiting its result. */
    awaitingResult: boolean;
};

export type StandingView = StandingRow & {
    team: Team;
};

// Only public players are ever turned into a PlayerView.
// PRIVACY: keep this type free of photos, birth dates and contact details.
export type PlayerView = {
    /** Roster entry id (a player in one team during one season). */
    id: ID;
    personId: ID;
    fullName: string;
    jerseyNumber: number | null;
    position: PlayerPosition | null;
    team: Team;
    season: Season;
};

export type CoachView = {
    /** Coach assignment id (a coach with one team during one season). */
    id: ID;
    personId: ID;
    fullName: string;
    role: CoachRole;
    team: Team;
    season: Season;
};

export type TeamView = Team & {
    club: Club | null;
    /**
     * What distinguishes this record from same-named ones: the competition
     * (category) it plays in, e.g. "منطقة القاهرة ناشئين تحت 16 سنة".
     * Imported teams repeat per competition, so a bare name is ambiguous.
     * Null when the team has no recorded participation.
     */
    contextLabel: string | null;
};

export type VenueView = Venue & {
    governorate: Governorate;
};

export type CompetitionView = Competition & {
    /** Null for national/international competitions. */
    governorate: Governorate | null;
    /** Current (else newest) season label, e.g. "2026/2027"; null if none. */
    seasonLabel: string | null;
};

// A club with its governorate and every team it fields (all age groups/squads).
export type ClubView = Club & {
    governorate: Governorate | null;
    teams: TeamView[];
};

// One club row of a linked-league aggregate table (senior + U16 points combined).
export type LinkedStandingView = {
    clubId: ID;
    club: Club;
    rank: number;
    /** Teams of this club that fed the aggregate (senior, U16, ...). */
    teamIds: ID[];
    played: number;
    won: number;
    lost: number;
    forfeits: number;
    pendingAppeals: number;
    scored: number;
    conceded: number;
    scoreDiff: number;
    leaguePoints: number;
};

export type NewsView = NewsArticle & {
    category: NewsCategory;
    competition: Competition | null;
    club: Club | null;
    team: Team | null;
};

export type GroupView = Group & {
    teams: Team[];
};

export type StageView = Stage & {
    groups: GroupView[];
};

// Everything a competition page needs for one selected season.
export type CompetitionDetails = {
    competition: CompetitionView;
    /** All seasons of the competition, newest first. */
    seasons: Season[];
    /** The selected season: the requested one, else the current one, else the newest. */
    season: Season | null;
    stages: StageView[];
};

// One competition entry of a team: which season, stage and group it plays in.
export type TeamParticipationView = {
    id: ID;
    competition: Competition;
    season: Season;
    stage: Stage;
    group: Group;
};

// A player across seasons. Null is returned instead when the player is not public.
export type PlayerProfile = {
    personId: ID;
    fullName: string;
    /** One entry per team and season, newest season first. */
    entries: PlayerView[];
};

export type CoachProfile = {
    personId: ID;
    fullName: string;
    assignments: CoachView[];
};

// Derived team statistics: every number is computed from counted results
// (finished / forfeit / awarded) already in the dataset. Nothing is invented.
export type TeamStats = {
    teamId: ID;
    played: number;
    won: number;
    lost: number;
    /** Win percentage, 0-100, rounded to one decimal. Null with no games. */
    winPercentage: number | null;
    scored: number;
    conceded: number;
    scoreDiff: number;
    /** Average points scored/conceded per game. Null with no games. */
    averageScored: number | null;
    averageConceded: number | null;
    home: { played: number; won: number; lost: number };
    away: { played: number; won: number; lost: number };
    /** Last five counted results across all competitions, oldest first. */
    form: FormResult[];
    streak: ResultStreak | null;
    /** Widest winning margin and the match it came in. Null with no wins. */
    biggestWin: { margin: number; match: MatchView } | null;
};

// Head-to-head summary between two teams, from counted results only.
export type HeadToHead = {
    teamAId: ID;
    teamBId: ID;
    played: number;
    teamAWins: number;
    teamBWins: number;
    teamAPoints: number;
    teamBPoints: number;
    /** Most recent meetings first (counted results only). */
    meetings: MatchView[];
};

/** One published stats page matched by search (see lib/stats-search.ts). */
export type StatsSearchResult = {
    id: string;
    slug: string;
    title: string;
    competition: string;
    season: string;
    /** What matched, e.g. «لاعب: ... · فريق ...» — shown under the title. */
    matchedLabel: string;
};

export type SearchResults = {
    query: string;
    clubs: ClubView[];
    teams: TeamView[];
    competitions: CompetitionView[];
    players: PlayerView[];
    coaches: CoachView[];
    venues: VenueView[];
    matches: MatchView[];
    news: NewsView[];
    statsPages: StatsSearchResult[];
};
