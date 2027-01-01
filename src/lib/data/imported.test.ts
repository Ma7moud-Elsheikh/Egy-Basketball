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
    it("reports the real counts and the empty sections", async () => {
        const availability = await data.getDataAvailability();
        expect(availability.source).toBe("imported");
        // After the 2026-12-25 client-site refresh (40 matches added,
        // 117 updated, 6 news, 1 competition, 14 teams; duplicate
        // fixtures dropped at display time only, source files keep
        // all 7,168).
        expect(availability.counts).toEqual({
            competitions: 158,
            teams: 2207,
            clubs: 574,
            matches: 7146,
            news: 191,
        });
        expect(availability.hasPlayers).toBe(false);
        expect(availability.hasCoaches).toBe(false);
        expect(availability.hasVenues).toBe(true);
    });

    it("never mixes mock people into the imported data; venues are the client files", async () => {
        expect((await data.getPlayers({}, { limit: 5 })).items).toEqual([]);
        expect((await data.getCoaches({}, { limit: 5 })).items).toEqual([]);
        expect((await data.getVenues({}, { limit: 5 })).items).toHaveLength(5);
        // All 108 venues are reachable, past the 100-item page cap.
        expect(await data.getAllVenues()).toHaveLength(108);
    });

    it("gives every team a unique slug", async () => {
        const entries = await data.getSitemapEntries();
        expect(entries.teams).toHaveLength(2207);
        expect(new Set(entries.teams).size).toBe(2207);
        expect(entries.matches).toHaveLength(7146);
        // 191 imported articles, but 12 are dated after this test's
        // 15 December clock: future-dated news is not advertised yet.
        expect(entries.news).toHaveLength(179);
        expect(entries.players).toEqual([]);
        expect(entries.venues).toHaveLength(108);
    });

    it("features the most recently active senior competition (Premier B, 22 Dec results)", async () => {
        const featured = await data.getFeaturedCompetitionDetails();
        expect(featured?.competition.slug).toBe("premier-b-men");
        expect(featured?.competition.name).not.toContain("ترتيب مجموعات");
    });

    it("lists today's real matches and caps the home list", async () => {
        const today = await data.getTodayMatches(100);
        expect(today.length).toBeGreaterThan(6);
        expect(today.every((match) => match.startsAt.startsWith("2026-12-15"))).toBe(true);
        expect(await data.getTodayMatches(6)).toHaveLength(6);
    });

    it("searches Arabic names with ranked, context-distinguished team cards", async () => {
        const results = await data.searchAll("الأهلي", 6);
        expect(results.teams.length).toBeGreaterThan(0);
        // Exact name first, and same-named squads are told apart by their
        // competition context instead of collapsing into one card.
        expect(results.teams[0].name).toContain("الأهلي");
        const keys = results.teams.map((team) => `${team.name}|${team.contextLabel ?? ""}`);
        expect(new Set(keys).size).toBe(keys.length);
        expect(results.teams.every((team) => team.contextLabel)).toBe(true);
    });

    it("paginates beyond the first hundred matches", async () => {
        const page = await data.getMatches(
            { status: ["finished"], order: "desc" },
            { limit: 12, cursor: "240" },
        );
        expect(page.items).toHaveLength(12);
        expect(page.nextCursor).not.toBeNull();
    });

    it("keeps news as full summary plus original source link", async () => {
        const [latest] = await data.getLatestNews(1);
        expect(latest.body).toBeTruthy();
        expect(latest.sourceUrl).toContain("egybasketball.com");
    });
});
