import type { ID } from "./common";

export type Governorate = {
    id: ID;
    slug: string;
    name: string;
};

export const COURT_TYPES = ["indoor", "outdoor"] as const;
export type CourtType = (typeof COURT_TYPES)[number];

// A court or sports hall.
export type Venue = {
    id: ID;
    slug: string;
    name: string;
    /** Street address shown to visitors. */
    address: string;
    /** Neighborhood or district inside the governorate, if known. */
    area: string | null;
    governorateId: ID;
    /** Both coordinates are present, or both are null. */
    latitude: number | null;
    longitude: number | null;
    /** Optional direct link to the location on Google Maps. */
    mapUrl: string | null;
    /** Real photo, or the generated branded venue image. */
    imageUrl?: string | null;

    // Optional details. A backend that does not have them can omit them or return null:
    // the venue page simply hides what is missing.
    /** Short plain-text description. */
    description?: string | null;
    /** Number of spectators the venue holds. */
    capacity?: number | null;
    courtType?: CourtType | null;
    /** Floor type as free text, for example "باركيه خشبي". */
    surface?: string | null;
    /** Short facility names, for example "موقف سيارات". */
    facilities?: string[];
    /** Opening hours as free text. */
    openingHours?: string | null;
};
