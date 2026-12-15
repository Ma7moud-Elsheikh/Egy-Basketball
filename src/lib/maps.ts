import type { Venue } from "@/types";

/** True when the venue has valid coordinates. Narrows the type so they can be used safely. */
export function hasCoordinates<T extends Venue>(
    venue: T,
): venue is T & { latitude: number; longitude: number } {
    return Number.isFinite(venue.latitude) && Number.isFinite(venue.longitude);
}

/**
 * Link that opens the venue in an external map app.
 * Uses the provided `mapUrl` when it is a web link, otherwise builds a link from the coordinates.
 * Returns null when neither is available.
 */
export function getMapLink(venue: Venue): string | null {
    // Only web links are allowed: data from a backend must never produce "javascript:" links
    if (venue.mapUrl && /^https?:\/\//i.test(venue.mapUrl)) return venue.mapUrl;

    if (hasCoordinates(venue)) {
        return `https://www.google.com/maps?q=${venue.latitude},${venue.longitude}`;
    }

    return null;
}
