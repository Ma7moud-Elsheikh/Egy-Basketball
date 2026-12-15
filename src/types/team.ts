import type { ID } from "./common";

export type Club = {
    id: ID;
    slug: string;
    name: string;
    /** Original/English name, when known. */
    nameEn: string | null;
    /** Home governorate/city, when known. */
    governorateId: ID | null;
    city: string | null;
    description: string | null;
    logoUrl: string | null;
};

export type Team = {
    id: ID;
    slug: string;
    name: string;
    /** Original/English name (foreign teams in international tournaments). */
    nameEn: string | null;
    /** Compact name for tight spaces such as mobile match cards. */
    shortName: string | null;
    clubId: ID | null;
    /** Country for foreign teams; null for Egyptian teams. */
    country: string | null;
    /** Squad inside the club, e.g. "A" / "B" / "C" or "الفريق الأول" / "تحت 16". */
    squadLabel: string | null;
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
