import type { ID, ISODateTime } from "./common";
import type { StandingZoneKind } from "./competition";

export const MATCH_STATUSES = [
    "scheduled",
    "live",
    "finished",
    "postponed",
    "cancelled",
    /** A team did not show up / withdrew: recorded 20-0, forfeiter gets forfeitPoints. */
    "forfeit",
    /** Result granted by an official decision. */
    "awarded",
    /**
     * Played, but the result is under appeal. The score is kept for display,
     * yet the match does NOT count in the standings until the appeal is decided
     * (the table is marked provisional instead).
     */
    "appeal_pending",
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

/** Score of one quarter (or overtime period), home first. */
export type QuarterScore = {
    home: number;
    away: number;
};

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
     * Venue name as published, when no venue record exists (imported data).
     * Display only: it never creates a venue page. Null when venueId is set
     * or when no venue name is known.
     */
    venueName: string | null;
    /**
     * Scheduled start. A postponed match keeps its original time here and
     * puts the new time in `postponedTo`; the reason goes in `statusNote`.
     */
    startsAt: ISODateTime;
    /**
     * True when only the calendar day is known and the time part of
     * `startsAt` is a placeholder (midnight). The UI must not show a time.
     */
    startsAtIsDateOnly: boolean;
    status: MatchStatus;
    /** Short public note such as the reason for a postponement or a decision. */
    statusNote: string | null;
    /** Null while the match is scheduled, postponed or cancelled. */
    homeScore: number | null;
    awayScore: number | null;
    /** Per-quarter scores when known. Null when only the final score is known. */
    quarterScores: QuarterScore[] | null;
    /** Current quarter (1-4, 5 and above for overtime). Only set while live. */
    period: number | null;
    /** New start time of a postponed match, when already decided. */
    postponedTo: ISODateTime | null;
    /** The team that forfeited. Only set for status "forfeit". */
    forfeitedByTeamId: ID | null;
    /** Where the result came from (federation document, named coverage...). */
    sourceName: string | null;
    sourceUrl: string | null;
    /** Last change time. Lets clients detect updates when polling. */
    updatedAt: ISODateTime;
};

/** One counted result from a team's point of view, for form displays. */
export type FormResult = "win" | "loss";

/** Current run of identical results, e.g. three wins in a row. */
export type ResultStreak = {
    type: FormResult;
    count: number;
};

// One row of a standings table. Computed from counted matches, never stored.
export type StandingRow = {
    teamId: ID;
    /** 1-based position after applying the stage's tie-break rules. */
    rank: number;
    played: number;
    won: number;
    lost: number;
    /** Matches this team forfeited (counted inside `lost`). */
    forfeits: number;
    /** Played matches under appeal: shown, but not counted above. */
    pendingAppeals: number;
    /** Total points scored and conceded across counted matches. */
    scored: number;
    conceded: number;
    scoreDiff: number;
    /** League points, calculated with the stage's ScoringRules. */
    leaguePoints: number;
    /** Highlight zone of this rank, from the group's zones. */
    zone: StandingZoneKind | null;
    /** Last five counted results, oldest first. Empty before the first game. */
    form: FormResult[];
    /** Current winning/losing run inside this group. Null before the first game. */
    streak: ResultStreak | null;
};

// ---------------------------------------------------------------------------
// Featured match + fan poll (types only for now; the UI comes in Phase 3)
// ---------------------------------------------------------------------------

/** Editorial pick shown on the home page. */
export type FeaturedMatch = {
    id: ID;
    matchId: ID;
    /** Short editorial headline, e.g. the occasion of the match. */
    headline: string | null;
    /** Display window; null bounds mean "from now" / "until the match ends". */
    displayFrom: ISODateTime | null;
    displayUntil: ISODateTime | null;
};

/**
 * Fan poll «مين هيكسب؟» attached to one match.
 * One vote per device, unchangeable, and voting closes when the match starts
 * (see isFanPollOpen in "@/lib/data").
 */
export type FanPoll = {
    id: ID;
    matchId: ID;
    question: string;
    opensAt: ISODateTime;
    /** Vote counts per side. The teams themselves come from the match. */
    homeVotes: number;
    awayVotes: number;
};
