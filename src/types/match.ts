import type { ID, ISODateTime } from "./common";

export const MATCH_STATUSES = [
    "scheduled",
    "live",
    "finished",
    "postponed",
    "cancelled",
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export type Match = {
    id: ID;
    groupId: ID;
    /** Round number inside the stage, when the competition uses rounds. */
    round: number | null;
    /** Must differ from awayTeamId. */
    homeTeamId: ID;
    awayTeamId: ID;
    venueId: ID | null;
    /**
     * Scheduled start. A postponed match keeps its original time,
     * and the reason can be explained in `statusNote`.
     */
    startsAt: ISODateTime;
    status: MatchStatus;
    /** Short public note such as the reason for a postponement. */
    statusNote: string | null;
    /** Null while the match is scheduled, postponed or cancelled. */
    homeScore: number | null;
    awayScore: number | null;
    /** Current quarter (1-4, 5 and above for overtime). Only set while live. */
    period: number | null;
    /** Last change time. Lets clients detect updates when polling. */
    updatedAt: ISODateTime;
};

// One row of a standings table. Computed from finished matches, never stored.
export type StandingRow = {
    teamId: ID;
    /** 1-based position after applying the competition's tie-break rules. */
    rank: number;
    played: number;
    won: number;
    lost: number;
    /** Total points scored and conceded across all finished matches. */
    scored: number;
    conceded: number;
    scoreDiff: number;
    /** League points, calculated with the stage's ScoringRules. */
    leaguePoints: number;
};
