import { describe, expect, it } from "vitest";
import type { Venue } from "@/types";
import { getMapLink, hasCoordinates } from "./maps";

const venue: Venue = {
    id: "venue-test",
    slug: "venue-test",
    name: "ملعب تجريبي",
    address: "عنوان تجريبي",
    area: null,
    governorateId: "gov-test",
    latitude: 30.0444,
    longitude: 31.2357,
    mapUrl: null,
};

describe("hasCoordinates", () => {
    it("is true only when both coordinates exist", () => {
        expect(hasCoordinates(venue)).toBe(true);
        expect(hasCoordinates({ ...venue, latitude: null, longitude: null })).toBe(false);
        expect(hasCoordinates({ ...venue, longitude: null })).toBe(false);
    });
});

describe("getMapLink", () => {
    it("uses the provided map link when it is a web link", () => {
        expect(getMapLink({ ...venue, mapUrl: "https://maps.example.com/place" })).toBe(
            "https://maps.example.com/place",
        );
    });

    it("builds a link from the coordinates when there is no map link", () => {
        expect(getMapLink(venue)).toBe("https://www.google.com/maps?q=30.0444,31.2357");
    });

    it("ignores a map link that is not a web link", () => {
        expect(getMapLink({ ...venue, mapUrl: "javascript:alert(1)" })).toBe(
            "https://www.google.com/maps?q=30.0444,31.2357",
        );
    });

    it("returns null when there is nothing to link to", () => {
        expect(getMapLink({ ...venue, latitude: null, longitude: null })).toBeNull();
    });

    it("still uses a web link when the venue has no coordinates", () => {
        expect(
            getMapLink({ ...venue, latitude: null, longitude: null, mapUrl: "https://x.example.com" }),
        ).toBe("https://x.example.com");
    });
}); 
