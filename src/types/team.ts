import type { ID } from "./common";

export type Club = {
    id: ID;
    slug: string;
    name: string;
    logoUrl: string | null;
};

export type Team = {
    id: ID;
    slug: string;
    name: string;
    /** Compact name for tight spaces such as mobile match cards. */
    shortName: string | null;
    clubId: ID | null;
    logoUrl: string | null;
};

// A player or a coach. PRIVACY: this type intentionally holds only a name.
// Birth dates, photos, phone numbers, emails and addresses must never be
// added here or returned by the API, because many players are minors.
export type Person = {
    id: ID;
    fullName: string;
};

export const PLAYER_POSITIONS = [
    "point_guard",
    "shooting_guard",
    "small_forward",
    "power_forward",
    "center",
] as const;
export type PlayerPosition = (typeof PLAYER_POSITIONS)[number];

// A player belonging to a team during one season.
// Unique per (seasonId, teamId, personId).
export type RosterEntry = {
    id: ID;
    seasonId: ID;
    teamId: ID;
    personId: ID;
    jerseyNumber: number | null;
    position: PlayerPosition | null;
    /**
     * When false the player must not be exposed publicly.
     * The data layer and the real API must filter these entries out.
     */
    isPublic: boolean;
};

export const COACH_ROLES = ["head", "assistant"] as const;
export type CoachRole = (typeof COACH_ROLES)[number];

// A coach managing a team during one season.
export type CoachAssignment = {
    id: ID;
    seasonId: ID;
    teamId: ID;
    personId: ID;
    role: CoachRole;
};
