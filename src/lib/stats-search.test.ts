import { describe, expect, it } from "vitest";

import { searchAll } from "@/lib/data/search";
import { seedStatsPages, type StatsPage } from "./stats-pages";
import { searchStatsPages } from "./stats-search";

// Phase 3: stats pages (and their players) are searchable; results
// link to /stats/<slug> and say what matched. The old search page
// hardcoded one U14 link for «إحصائيات» queries.
describe("stats pages search", () => {
    const pages = seedStatsPages();

    it("finds a page by a player name and names the player and team", () => {
        const [result] = searchStatsPages(pages, "Yehia Mostafa");
        expect(result?.slug).toBe("u14-cairo-finals");
        expect(result?.matchedLabel).toContain("لاعب: Yehia Mostafa");
        expect(result?.matchedLabel).toContain("فريق");
    });

    it("finds a page by team, competition and season", () => {
        expect(searchStatsPages(pages, "الأهلي")[0]?.matchedLabel).toContain("فريق:");
        expect(searchStatsPages(pages, "نهائيات منطقة القاهرة")[0]?.slug).toBe(
            "u14-cairo-finals",
        );
        expect(searchStatsPages(pages, "2026/2027")[0]?.slug).toBe("u14-cairo-finals");
    });

    it("«إحصائيات» lists published pages — and nothing when none are published", () => {
        expect(searchStatsPages(pages, "إحصائيات").map((r) => r.slug)).toEqual([
            "u14-cairo-finals",
        ]);
        expect(searchStatsPages(pages, "stats").map((r) => r.slug)).toEqual([
            "u14-cairo-finals",
        ]);
        // Deleted/unpublished pages must not answer (no hardcoded link).
        expect(searchStatsPages([], "إحصائيات")).toEqual([]);
        expect(searchStatsPages([], "Yehia Mostafa")).toEqual([]);
    });

    it("does not match unrelated queries or one-letter queries", () => {
        expect(searchStatsPages(pages, "كرة قدم")).toEqual([]);
        expect(searchStatsPages(pages, "ي")).toEqual([]);
    });

    it("ranks a player-name match above a passing mention and respects the limit", () => {
        const other: StatsPage = {
            id: "other",
            slug: "other-page",
            title: "صفحة أخرى عن Yehia Mostafa",
            competition: "بطولة أخرى",
            season: "2025/2026",
            source: "",
            updatedAt: "",
            teams: [{ id: "t1", name: "فريق آخر", players: [] }],
        };
        const results = searchStatsPages([other, ...pages], "Yehia Mostafa", 1);
        expect(results).toHaveLength(1);
        expect(results[0]?.slug).toBe("u14-cairo-finals");
    });
});

describe("searchAll stats integration", () => {
    it("includes statsPages in the combined results", async () => {
        const byPlayer = await searchAll("Yehia Mostafa", 5);
        expect(byPlayer.statsPages[0]?.slug).toBe("u14-cairo-finals");
        expect(byPlayer.statsPages[0]?.matchedLabel).toContain("Yehia Mostafa");
        const byIndex = await searchAll("إحصائيات", 5);
        expect(byIndex.statsPages[0]?.slug).toBe("u14-cairo-finals");
    });
});
