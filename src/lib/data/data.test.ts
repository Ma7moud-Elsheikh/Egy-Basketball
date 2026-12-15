import { describe, expect, it, vi } from "vitest";
import {
    getLiveMatches,
    getMatches,
    getPlayerProfile,
    getPlayers,
    getRecentResults,
    getSitemapEntries,
    getStandings,
    getTeamBySlug,
    getTeamRoster,
    getTeams,
    getTodayMatches,
    getUpcomingMatches,
    searchAll,
} from "@/lib/data";

// The data layer reads the clock through "@/lib/time", which needs the Next.js runtime.
// In tests the clock is replaced with a fixed moment: November 2, 2026 at 12:00 in Cairo.
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

const HIDDEN_PLAYERS = ["person-p06", "person-p23"];

const ids = (matches: readonly { id: string }[]): string[] => matches.map((match) => match.id);

describe("standings", () => {
    it("ranks group A from the finished matches only", async () => {
        const rows = await getStandings("group-a");
        expect(rows.map((row) => row.teamId)).toEqual(["team-1", "team-4", "team-3", "team-2"]);
        expect(rows.map((row) => row.leaguePoints)).toEqual([4, 2, 2, 1]);
    });

    it("calculates every number of the leader", async () => {
        const [leader] = await getStandings("group-a");
        expect(leader).toMatchObject({
            teamId: "team-1",
            rank: 1,
            played: 2,
            won: 2,
            lost: 0,
            scored: 148,
            conceded: 116,
            scoreDiff: 32,
            leaguePoints: 4,
        });
    });

    it("does not count the live match", async () => {
        // Team 4 plays the live match (match-04) but only has one finished game
        const rows = await getStandings("group-a");
        expect(rows.find((row) => row.teamId === "team-4")?.played).toBe(1);
    });

    it("breaks ties by score difference (placeholder rule)", async () => {
        // Teams 4 and 3 both have 2 points: team 4 is ahead (+6 against -24)
        const rows = await getStandings("group-a");
        expect(rows[1].teamId).toBe("team-4");
        expect(rows[2].teamId).toBe("team-3");
    });

    it("ranks group B", async () => {
        const rows = await getStandings("group-b");
        expect(rows.map((row) => row.teamId)).toEqual(["team-8", "team-5", "team-6", "team-7"]);
    });

    it("returns an empty list for an unknown group", async () => {
        expect(await getStandings("group-xyz")).toEqual([]);
    });
});

describe("privacy: hidden players", () => {
    it("returns no profile for a hidden player", async () => {
        for (const personId of HIDDEN_PLAYERS) {
            expect(await getPlayerProfile(personId)).toBeNull();
        }
    });

    it("gives a hidden player exactly the same result as an unknown id", async () => {
        expect(await getPlayerProfile("person-p06")).toEqual(
            await getPlayerProfile("person-does-not-exist"),
        );
    });

    it("still returns the profile of a public player", async () => {
        const profile = await getPlayerProfile("person-p01");
        expect(profile?.fullName).toBe("لاعبة تجريبية 1");
    });

    it("keeps hidden players out of team rosters", async () => {
        const team = await getTeamBySlug("test-team-2");
        if (!team) throw new Error("Fixture team test-team-2 was not found");

        const roster = await getTeamRoster(team.id);
        expect(roster).toHaveLength(4);
        expect(roster.map((player) => player.personId)).not.toContain("person-p06");
    });

    it("keeps hidden players out of the player list", async () => {
        const page = await getPlayers({}, { limit: 100 });
        expect(page.items).toHaveLength(38);
        for (const personId of HIDDEN_PLAYERS) {
            expect(page.items.map((player) => player.personId)).not.toContain(personId);
        }
    });

    it("keeps hidden players out of search results", async () => {
        const hiddenSix = await searchAll("لاعبة تجريبية 6");
        const hiddenTwentyThree = await searchAll("لاعبة تجريبية 23");
        expect(hiddenSix.players).toEqual([]);
        expect(hiddenTwentyThree.players).toEqual([]);

        // Search itself works: a public player is found
        const publicSeven = await searchAll("لاعبة تجريبية 7");
        expect(publicSeven.players.map((player) => player.personId)).toEqual(["person-p07"]);
    });

    it("keeps hidden players out of the sitemap", async () => {
        const entries = await getSitemapEntries();
        expect(entries.players).toHaveLength(38);
        for (const personId of HIDDEN_PLAYERS) {
            expect(entries.players).not.toContain(personId);
        }
    });
});

describe("matches", () => {
    it("lists today's matches in Cairo time, soonest first", async () => {
        expect(ids(await getTodayMatches())).toEqual(["match-04", "match-11", "match-05"]);
    });

    it("lists live matches", async () => {
        expect(ids(await getLiveMatches())).toEqual(["match-04"]);
    });

    it("lists only scheduled matches as upcoming (no postponed or cancelled ones)", async () => {
        expect(ids(await getUpcomingMatches(20))).toEqual([
            "match-11",
            "match-05",
            "match-06",
            "match-12",
        ]);
    });

    it("lists recent results, newest first", async () => {
        expect(ids(await getRecentResults(10))).toEqual([
            "match-03",
            "match-08",
            "match-07",
            "match-02",
            "match-01",
        ]);
    });

    it("filters matches by team, home or away", async () => {
        const page = await getMatches({ teamId: "team-1" });
        expect(ids(page.items)).toEqual(["match-01", "match-03", "match-05"]);
    });

    it("paginates without repeating matches", async () => {
        const first = await getMatches({}, { limit: 5 });
        const second = await getMatches({}, { limit: 5, cursor: first.nextCursor ?? undefined });
        const third = await getMatches({}, { limit: 5, cursor: second.nextCursor ?? undefined });

        expect(first.items).toHaveLength(5);
        expect(second.items).toHaveLength(5);
        expect(third.items).toHaveLength(2);
        expect(third.nextCursor).toBeNull();

        const all = [...first.items, ...second.items, ...third.items];
        expect(new Set(ids(all)).size).toBe(12);
    });
});

describe("Arabic search", () => {
    it("finds a team with different spelling and Arabic digits", async () => {
        const page = await getTeams({ query: "تجريبى ٣" });
        expect(page.items.map((team) => team.slug)).toEqual(["test-team-3"]);
    });
});
