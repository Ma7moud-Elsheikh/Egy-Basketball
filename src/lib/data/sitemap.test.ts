import { describe, expect, it, vi } from "vitest";
import { getClubBySlug, getDataAvailability, getSitemapEntries } from "@/lib/data";
import { legacyRedirects } from "@/lib/legacy-redirects";
import { routes } from "@/lib/routes";
import { allSitemapPaths, FORM_PAGE_PATHS, staticSitemapPaths } from "@/lib/sitemap-paths";
import { getStore } from "./store";

// The data layer reads the clock through "@/lib/time", which needs the
// Next.js runtime (same stub as data.test.ts).
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

describe("sitemap club slugs (single source)", () => {
    it("advertises exactly the recorded-name clubs from the adapted collection", async () => {
        const entries = await getSitemapEntries();
        const { clubs } = await getStore();
        const expected = clubs.filter((club) => club.nameIsRecorded).map((club) => club.slug);
        expect(entries.clubs).toEqual(expected);
        expect(new Set(entries.clubs).size).toBe(entries.clubs.length);
    });

    it("every advertised club slug opens a club page via routes.club", async () => {
        const entries = await getSitemapEntries();
        for (const slug of entries.clubs) {
            const club = await getClubBySlug(slug);
            expect(club, `club slug from sitemap does not resolve: ${slug}`).not.toBeNull();
            expect(routes.club(club!.slug)).toBe(routes.club(slug));
        }
    });
});

describe("sitemap static-page policy", () => {
    it("keeps every form page out of the sitemap", async () => {
        const entries = await getSitemapEntries();
        const paths = allSitemapPaths(entries, (await getDataAvailability()), false);
        for (const formPath of FORM_PAGE_PATHS) {
            expect(paths).not.toContain(formPath);
        }
        expect(FORM_PAGE_PATHS).toEqual([
            routes.register,
            routes.academy,
            routes.returnToBasket,
            routes.registerVenue,
            routes.postOpportunity,
        ]);
    });

    it("has no duplicate paths and keeps the content sections", async () => {
        const entries = await getSitemapEntries();
        const paths = allSitemapPaths(entries, (await getDataAvailability()), false);
        expect(new Set(paths).size).toBe(paths.length);
        for (const path of [
            routes.home,
            routes.matches,
            routes.competitions,
            routes.teams,
            routes.clubs,
            routes.news,
            routes.zones,
            routes.about,
            routes.privacy,
        ]) {
            expect(paths).toContain(path);
        }
        // Utility / not-ready pages stay out.
        expect(paths).not.toContain(routes.search);
        expect(paths).not.toContain(routes.following);
        expect(paths).not.toContain(routes.contact);
    });

    it("only advertises data-backed listings when the dataset has them", () => {
        const empty = { hasPlayers: false, hasCoaches: false, hasVenues: false };
        const paths = staticSitemapPaths(empty, false);
        expect(paths).not.toContain(routes.players);
        expect(paths).not.toContain(routes.coaches);
        expect(paths).not.toContain(routes.venues);

        const full = { hasPlayers: true, hasCoaches: true, hasVenues: true };
        // Players additionally need the client indexing approval flag.
        expect(staticSitemapPaths(full, false)).not.toContain(routes.players);
        expect(staticSitemapPaths(full, true)).toContain(routes.players);
        expect(staticSitemapPaths(full, false)).toContain(routes.coaches);
        expect(staticSitemapPaths(full, false)).toContain(routes.venues);
    });
});

describe("legacy redirects", () => {
    it("covers the four legacy URLs from the 2026-12-25 review, permanently", () => {
        expect(legacyRedirects).toEqual([
            {
                source: "/competitions/premier-league-men",
                destination: "/competitions/premier-men",
                permanent: true,
            },
            { source: "/zones/cairo", destination: "/zones", permanent: true },
            {
                source: "/register/venue-academy",
                destination: "/register/venue",
                permanent: true,
            },
            {
                source: "/register/back-to-basketball",
                destination: "/register/return-to-basket",
                permanent: true,
            },
        ]);
    });

    it("never advertises a legacy source in the sitemap", async () => {
        const entries = await getSitemapEntries();
        const paths = allSitemapPaths(entries, (await getDataAvailability()), false);
        for (const redirect of legacyRedirects) {
            expect(paths).not.toContain(redirect.source);
            expect(redirect.destination).not.toBe(redirect.source);
        }
        // Static destinations are real routes; the competition destination
        // is verified against the imported data by scripts/audit-sitemap.mjs
        // (the mock dataset has no premier-men competition).
        expect(routes.zones).toBe("/zones");
        expect(routes.registerVenue).toBe("/register/venue");
        expect(routes.returnToBasket).toBe("/register/return-to-basket");
    });
});
