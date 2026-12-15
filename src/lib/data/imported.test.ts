import { beforeAll, describe, expect, it, vi } from "vitest";

// Integration test over the real imported dataset (Phase 2). The clock is
// fixed at the extraction day, 15 December 2026, so "today" is deterministic.
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-12-15T10:00:00Z") };
});

type DataLayer = typeof import("@/lib/data");
let data: DataLayer;

beforeAll(async () => {
    vi.stubEnv("DATA_SOURCE", "imported");
    vi.resetModules();
    data = await import("@/lib/data");
});

describe("imported dataset wiring", () => {
    it("reports the real counts and the empty sections", () => {
        const availability = data.getDataAvailability();
        expect(availability.source).toBe("imported");
        expect(availability.counts).toEqual({
            competitions: 146,
            teams: 1783,
            clubs: 444,
            matches: 5293,
            news: 171,
        });
        expect(availability.hasPlayers).toBe(false);
        expect(availability.hasCoaches).toBe(false);
        expect(availability.hasVenues).toBe(false);
    });

    it("never mixes mock people or venues into the imported data", async () => {
        expect((await data.getPlayers({}, { limit: 5 })).items).toEqual([]);
        expect((await data.getCoaches({}, { limit: 5 })).items).toEqual([]);
        expect((await data.getVenues({}, { limit: 5 })).items).toEqual([]);
    });

    it("gives every team a unique slug", async () => {
        const entries = await data.getSitemapEntries();
        expect(entries.teams).toHaveLength(1783);
        expect(new Set(entries.teams).size).toBe(1783);
        expect(entries.matches).toHaveLength(5293);
        expect(entries.news).toHaveLength(171);
        expect(entries.players).toEqual([]);
        expect(entries.venues).toEqual([]);
    });

    it("features the most recently active senior competition (WBLA)", async () => {
        const featured = await data.getFeaturedCompetitionDetails();
        expect(featured?.competition.slug).toBe("wbla-2026");
        expect(featured?.competition.name).not.toContain("ترتيب مجموعات");
    });

    it("lists today's real matches and caps the home list", async () => {
        const today = await data.getTodayMatches(100);
        expect(today.length).toBeGreaterThan(6);
        expect(today.every((match) => match.startsAt.startsWith("2026-12-15"))).toBe(true);
        expect(await data.getTodayMatches(6)).toHaveLength(6);
    });

    it("searches Arabic names without duplicate team cards", async () => {
        const results = await data.searchAll("الأهلي", 6);
        expect(results.teams.length).toBeGreaterThan(0);
        const names = results.teams.map((team) => team.name);
        expect(new Set(names).size).toBe(names.length);
    });

    it("paginates beyond the first hundred matches", async () => {
        const page = await data.getMatches(
            { status: ["finished"], order: "desc" },
            { limit: 12, cursor: "240" },
        );
        expect(page.items).toHaveLength(12);
        expect(page.nextCursor).not.toBeNull();
    });

    it("keeps news as excerpt plus original source link", async () => {
        const [latest] = await data.getLatestNews(1);
        expect(latest.body).toBeNull();
        expect(latest.sourceUrl).toContain("egybasketball.com");
    });
});
