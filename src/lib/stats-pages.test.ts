import { describe, expect, it } from "vitest";
import { rankedPlayers, seedStatsPages, shootingPct, validateStatsPage } from "./stats-pages";

describe("stats pages", () => {
    it("seeds U14 page with 4 teams and 60 players", () => {
        const [page] = seedStatsPages();
        expect(page.teams).toHaveLength(4);
        expect(page.teams.reduce((s, t) => s + t.players.length, 0)).toBe(60);
        expect(validateStatsPage(page)).toBeNull();
    });
    it("ranks by efficiency per game, under 5 games unranked", () => {
        const rows = rankedPlayers(seedStatsPages()[0].teams[0]);
        expect(rows[0].player.name).toBe("Yehia Mostafa");
        expect(rows[0].rank).toBe(1);
        expect(rows.at(-1)?.rank).toBeNull();
    });
    it("computes shooting percentage", () => {
        expect(shootingPct("32/80")).toBe("40.0");
        expect(shootingPct("0/0")).toBe("0.0");
    });
});
