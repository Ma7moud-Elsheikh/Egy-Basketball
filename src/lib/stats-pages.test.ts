import { describe, expect, it } from "vitest";
import {
    efficiencyPerGame,
    normalizeStatsId,
    normalizeStatsPages,
    rankedPlayers,
    seedStatsPages,
    shootingPct,
    statsPlayerRowId,
    statsTeamRowId,
    validateStatsPage,
    validateStatsPages,
    type StatsPage,
} from "./stats-pages";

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
    // Phase 3 EF bug: stored row ids are composite
    // ("<page>:<team>:<player>"); reads handed them back raw, so each
    // save composed them again until ids passed the 100-char limit
    // and every save was refused. Simulate save (compose row ids) ->
    // read (normalize) repeatedly: ids must stay stable and valid,
    // and the EF values the preview shows must be the saved ones.
    it("save/read round-trips keep ids stable, valid and EF intact", () => {
        let pages: StatsPage[] = seedStatsPages();
        const originalEf = pages[0].teams[0].players.map((p) => efficiencyPerGame(p));
        for (let cycle = 0; cycle < 12; cycle += 1) {
            const stored: StatsPage[] = pages.map((page) => ({
                ...page,
                teams: page.teams.map((team) => ({
                    ...team,
                    id: statsTeamRowId(page.id, team.id),
                    players: team.players.map((player) => ({
                        ...player,
                        id: statsPlayerRowId(page.id, team.id, player.id),
                    })),
                })),
            }));
            pages = normalizeStatsPages(stored);
            expect(validateStatsPages(pages)).toBeNull();
            expect(pages[0].teams[0].id).toBe("team-0");
            expect(pages[0].teams[0].players[0].id).toBe("p-0-0");
        }
        expect(pages[0].teams[0].players.map((p) => efficiencyPerGame(p))).toEqual(originalEf);
    });

    it("repairs already-bloated ids past the validation limit on read", () => {
        const [page] = seedStatsPages();
        const bloatedTeamId = Array.from({ length: 30 }, () => page.id).join(":") + ":team-0";
        const bloatedPlayerId = `${bloatedTeamId}:${bloatedTeamId}:p-0-0`;
        expect(bloatedPlayerId.length).toBeGreaterThan(100);
        const bloated: StatsPage[] = [
            {
                ...page,
                teams: page.teams.map((team, index) =>
                    index === 0
                        ? {
                              ...team,
                              id: bloatedTeamId,
                              players: team.players.map((player, playerIndex) =>
                                  playerIndex === 0
                                      ? { ...player, id: bloatedPlayerId }
                                      : player,
                              ),
                          }
                        : team,
                ),
            },
        ];
        // The bloated set is exactly what validation used to refuse…
        expect(validateStatsPages(bloated)).not.toBeNull();
        // …and normalization (applied on read and before save) fixes it.
        const repaired = normalizeStatsPages(bloated);
        expect(repaired[0].teams[0].id).toBe("team-0");
        expect(repaired[0].teams[0].players[0].id).toBe("p-0-0");
        expect(validateStatsPages(repaired)).toBeNull();
    });

    it("normalizeStatsId keeps bare ids and takes the last segment", () => {
        expect(normalizeStatsId("team-0")).toBe("team-0");
        expect(normalizeStatsId("page:team-0")).toBe("team-0");
        expect(normalizeStatsId("page:page:team-0:page:team-0:p-0-0")).toBe("p-0-0");
        expect(statsTeamRowId("page", "page:team-0")).toBe("page:team-0");
        expect(statsPlayerRowId("page", "page:team-0", "page:team-0:p-0-0")).toBe(
            "page:team-0:p-0-0",
        );
    });
});
