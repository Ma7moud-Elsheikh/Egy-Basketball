import type { Gender, ID, ISODate } from "./common";

export type AgeGroup = {
    /** Stable machine code, e.g. "u18". */
    code: string;
    /** Arabic display label, e.g. "تحت 18 سنة". */
    label: string;
};

// Hierarchy: Competition -> Season -> Stage -> Group -> TeamParticipation.

export type Competition = {
    id: ID;
    slug: string;
    name: string;
    gender: Gender;
    ageGroup: AgeGroup;
    governorateId: ID;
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

export const STAGE_TYPES = ["league", "group_stage", "knockout"] as const;
export type StageType = (typeof STAGE_TYPES)[number];

// Points awarded in the standings. These values come from each competition's
// official rules and must never be hard-coded in the UI.
export type ScoringRules = {
    winPoints: number;
    lossPoints: number;
};

export type Stage = {
    id: ID;
    seasonId: ID;
    name: string;
    type: StageType;
    /** Position of the stage inside the season, starting at 1. */
    order: number;
    scoringRules: ScoringRules;
};

// Every stage has at least one group. A stage without real groups
// (for example a single league table) uses one default group.
export type Group = {
    id: ID;
    stageId: ID;
    name: string;
    order: number;
};

// A team taking part in a group. Unique per (groupId, teamId).
// The same team can appear in many competitions through different groups.
export type TeamParticipation = {
    id: ID;
    groupId: ID;
    teamId: ID;
};
