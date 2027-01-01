import { describe, expect, it } from "vitest";

import governorates from "@/data/imported/governorates.json";
import {
    academyForm,
    directoryForm,
    opportunityForm,
    returnToBasketForm,
    venueForm,
} from "@/lib/forms";
import { routes } from "@/lib/routes";
import {
    ALL_BANNER_SLOTS,
    BANNER_REVALIDATE_PATHS,
    SERVICE_BANNER_SLOTS,
    ZONE_BANNER_SLOTS,
    bannerPlacementSummary,
    isBannerSlotKey,
    serviceBannerKey,
    unknownBannerKeys,
    unpublishedLocalBanners,
    zoneBannerKey,
} from "./banner-slots";

// Phase 3: every dashboard banner slot must have a real display site,
// and every display site must read a registry key. These tests pin
// the registry to the data/forms/routes it serves.
describe("banner slot registry", () => {
    it("has unique keys and a placement for every slot", () => {
        const keys = ALL_BANNER_SLOTS.map((slot) => slot.key);
        expect(new Set(keys).size).toBe(keys.length);
        for (const slot of ALL_BANNER_SLOTS) {
            expect(slot.placements.length).toBeGreaterThan(0);
            expect(bannerPlacementSummary(slot)).toContain("مواضع الظهور:");
            for (const placement of slot.placements) {
                expect(placement.path.startsWith("/")).toBe(true);
                expect(bannerPlacementSummary(slot)).toContain(placement.path);
            }
        }
    });

    it("zone slots match the imported governorates exactly", () => {
        expect(ZONE_BANNER_SLOTS.map((slot) => slot.slug).sort()).toEqual(
            governorates.map((g) => g.slug).sort(),
        );
        for (const slot of ZONE_BANNER_SLOTS) {
            expect(slot.key).toBe(zoneBannerKey(slot.slug));
            expect(slot.placements).toEqual([
                { path: routes.zones, label: `كارت منطقة ${slot.name} في صفحة المناطق` },
            ]);
            expect(slot.defaultImage).toBeTruthy();
        }
    });

    it("every service slot shows on the home card and its destination page", () => {
        expect(SERVICE_BANNER_SLOTS).toHaveLength(6);
        for (const slot of SERVICE_BANNER_SLOTS) {
            expect(slot.key).toBe(serviceBannerKey(slot.title));
            const paths = slot.placements.map((placement) => placement.path);
            expect(paths).toContain(routes.home);
            expect(paths).toContain(slot.href);
            expect(slot.defaultImage).toBeTruthy();
        }
        // Opportunities + post share the one «الفرص» slot.
        const opportunities = SERVICE_BANNER_SLOTS.find((slot) => slot.title === "الفرص");
        expect(opportunities?.placements.map((p) => p.path)).toEqual([
            routes.home,
            routes.opportunities,
            routes.postOpportunity,
        ]);
    });

    it("registration forms point at registry slots (academy title differs)", () => {
        expect(academyForm.title).not.toBe("أكاديمية العودة للسلة");
        expect(academyForm.bannerKey).toBe(serviceBannerKey("أكاديمية العودة للسلة"));
        expect(returnToBasketForm.bannerKey).toBe(serviceBannerKey("ارجع للباسكت"));
        expect(directoryForm.bannerKey).toBe(serviceBannerKey("سجّل نفسك في الدليل"));
        expect(venueForm.bannerKey).toBe(serviceBannerKey("سجّل ملعبك أو أكاديميتك"));
        expect(opportunityForm.bannerKey).toBe(serviceBannerKey("الفرص"));
        for (const form of [
            academyForm,
            returnToBasketForm,
            directoryForm,
            venueForm,
            opportunityForm,
        ]) {
            expect(isBannerSlotKey(form.bannerKey)).toBe(true);
        }
    });

    it("revalidate paths cover every placement exactly once", () => {
        expect([...BANNER_REVALIDATE_PATHS].sort()).toEqual(
            [
                routes.home,
                routes.zones,
                routes.academy,
                routes.returnToBasket,
                routes.register,
                routes.registerVenue,
                routes.opportunities,
                routes.postOpportunity,
                routes.learn,
            ].sort(),
        );
    });

    it("flags saved keys with no display site instead of hiding them", () => {
        expect(
            unknownBannerKeys({
                [serviceBannerKey("الفرص")]: "https://example.com/a.webp",
                "service:خدمة قديمة": "https://example.com/b.webp",
                "zone:gov-unknown": "https://example.com/c.webp",
            }),
        ).toEqual(["service:خدمة قديمة", "zone:gov-unknown"]);
        expect(unknownBannerKeys({})).toEqual([]);
    });
});

describe("unpublishedLocalBanners (round 4)", () => {
    it("surfaces local banners missing from the database", () => {
        expect(
            unpublishedLocalBanners(
                { "zone:giza": "https://example.com/g.webp", "service:الفرص": "https://example.com/o.webp" },
                {},
            ),
        ).toEqual({
            "zone:giza": "https://example.com/g.webp",
            "service:الفرص": "https://example.com/o.webp",
        });
    });

    it("excludes values already published identically", () => {
        expect(
            unpublishedLocalBanners(
                { "zone:giza": "https://example.com/g.webp" },
                { "zone:giza": "https://example.com/g.webp" },
            ),
        ).toEqual({});
    });

    it("excludes empty local values", () => {
        expect(unpublishedLocalBanners({ "zone:giza": "" }, {})).toEqual({});
    });
});
