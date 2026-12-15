import type { Gender, ID, ISODate } from "./common";

export type AgeGroup = {
    /** Stable machine code, e.g. "u18". */
    code: string;
    /** Arabic display label, e.g. "تحت 18 سنة". */
    label: string;
};

// Hierarchy: Competition -> Season -> Stage -> Group -> TeamParticipation.

export const COMPETITION_SCOPES = ["regional", "national", "international"] as const;
export type CompetitionScope = (typeof COMPETITION_SCOPES)[number];

export type Competition = {
    id: ID;
    slug: string;
    name: string;
    /** Original/English name for international competitions, when known. */
    nameEn: string | null;
    gender: Gender;
    scope: CompetitionScope;
    /** Null for senior (men/women) competitions: seniors are not an age group. */
    ageGroup: AgeGroup | null;
    /** Null for national and international competitions. */
    governorateId: ID | null;
    logoUrl: string | null;
    description: string | null;
};

export type Season = {
    id: ID;
    competitionId: ID;
    /** Display label, e.g. "2026/2027". */
    label: string;
    startDate: ISODate | null;
    endDate: ISODate | null;
    isCurrent: boolean;
};

export const STAGE_TYPES = [
    "league",
    "group_stage",
    "knockout",
    "placement",
    "two_legged",
    "deciding_match",
] as const;
export type StageType = (typeof STAGE_TYPES)[number];

// Points awarded in the standings. These values come from each competition's
// official rules and must never be hard-coded in the UI. A forfeiting team
// usually gets 0, which is NOT the same as the ordinary loss point.
export type ScoringRules = {
    winPoints: number;
    lossPoints: number;
    /** Points for the team that forfeits / does not show up. */
    forfeitPoints: number;
    /** Points for the winner of a match awarded by decision. */
    awardedWinPoints: number;
    /** Points for the loser of a match awarded by decision (when it did not forfeit). */
    awardedLossPoints: number;
};

export const TIE_BREAKERS = [
    "league_points",
    "head_to_head",
    "wins",
    "score_diff",
    "scored",
    "name",
] as const;
export type TieBreaker = (typeof TIE_BREAKERS)[number];

export type Stage = {
    id: ID;
    seasonId: ID;
    name: string;
    type: StageType;
    /** Position of the stage inside the season, starting at 1. */
    order: number;
    scoringRules: ScoringRules;
    /** Ordered tie-break criteria for this stage's standings. */
    tieBreakers: TieBreaker[];
    /**
     * Linked league (دوري المرتبط): the other stage whose points are added to
     * this stage's points per CLUB (senior team + its U16 team). The link is
     * symmetric: both stages point at each other. Null when not linked.
     */
    linkedStageId: ID | null;
};

export const STANDING_ZONE_KINDS = ["champion", "promotion", "playoff", "relegation"] as const;
export type StandingZoneKind = (typeof STANDING_ZONE_KINDS)[number];

/** A highlighted rank range in a standings table, e.g. promotion places 1-2. */
export type StandingZone = {
    kind: StandingZoneKind;
    /** First rank in the zone (1-based, inclusive). */
    fromRank: number;
    /** Last rank in the zone (inclusive, >= fromRank). */
    toRank: number;
    /** Optional public label; the UI falls back to the zone kind label. */
    label: string | null;
};

// Every stage has at least one group. A stage without real groups
// (for example a single league table) uses one default group.
export type Group = {
    id: ID;
    stageId: ID;
    name: string;
    order: number;
    /** Promotion / playoff / relegation / champion rank ranges. */
    zones: StandingZone[];
    /**
     * True while the table can still change for non-sporting reasons:
     * an incomplete round, a pending appeal, unplayed postponed matches...
     */
    isProvisional: boolean;
    /** Explanatory notes shown under the table, in display order. */
    notes: string[];
};

// A team taking part in a group. Unique per (groupId, teamId).
// The same team can appear in many competitions through different groups.
export type TeamParticipation = {
    id: ID;
    groupId: ID;
    teamId: ID;
};
