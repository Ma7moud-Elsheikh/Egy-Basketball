import type { ID } from "./common";
import type { Competition, Group, Season, Stage } from "./competition";
import type { Match, StandingRow } from "./match";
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
};

export type VenueView = Venue & {
    governorate: Governorate;
};

export type CompetitionView = Competition & {
    governorate: Governorate;
};

export type NewsView = NewsArticle & {
    category: NewsCategory;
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

export type SearchResults = {
    query: string;
    teams: TeamView[];
    competitions: CompetitionView[];
    players: PlayerView[];
    coaches: CoachView[];
    venues: VenueView[];
    matches: MatchView[];
    news: NewsView[];
};
