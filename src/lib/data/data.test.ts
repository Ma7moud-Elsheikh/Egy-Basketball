import { describe, expect, it, vi } from "vitest";
import {
    getClubTeams,
    getCompetitions,
    getLinkedStandings,
    getLiveMatches,
    getNews,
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
    isFanPollOpen,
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

    it("lists upcoming with the canonical definition (live + postponed + cancelled visible)", async () => {
        // Stage 3 unification: every «القادمة» section shares this
        // definition, so live (04), postponed (09) and cancelled (10)
        // appear alongside the scheduled ones, soonest first.
        expect(ids(await getUpcomingMatches(20))).toEqual([
            "match-04",
            "match-11",
            "match-05",
            "match-09",
            "match-06",
            "match-10",
            "match-12",
        ]);
    });

    it("lists recent results, newest first", async () => {
        expect(ids(await getRecentResults(10))).toEqual([
            "match-03",
            "match-08",
            "match-07",
            "match-deciding-1",
            "match-02",
            "match-01",
            "match-intl-2",
            "match-intl-1",
            "match-linked-u3",
            "match-linked-s4",
        ]);
    });

    it("filters matches by team, home or away", async () => {
        const page = await getMatches({ teamId: "team-1" });
        expect(ids(page.items)).toEqual(["match-01", "match-03", "match-05"]);
    });

    it("paginates without repeating matches", async () => {
        const seen: string[] = [];
        let cursor: string | undefined;
        do {
            const page = await getMatches({}, { limit: 5, cursor });
            seen.push(...ids(page.items));
            cursor = page.nextCursor ?? undefined;
        } while (cursor);

        expect(seen).toHaveLength(22);
        expect(new Set(seen).size).toBe(22);
    });
});

describe("Arabic search", () => {
    it("finds a team with different spelling and Arabic digits", async () => {
        const page = await getTeams({ query: "تجريبى ٣" });
        expect(page.items.map((team) => team.slug)).toEqual([
            "test-team-3",
            "test-club-3-senior",
            "test-club-3-u16",
        ]);
    });
});

describe("phase 1 data model", () => {
    it("gives a forfeiting team 0 points for that match, not the loss point", async () => {
        const rows = await getStandings("group-linked-senior");
        const forfeiter = rows.find((row) => row.teamId === "team-senior-4");
        // Forfeit (0) + one ordinary loss (1) = 1, never 1 + 1.
        expect(forfeiter).toMatchObject({ played: 2, lost: 2, forfeits: 1, leaguePoints: 1 });
        const winner = rows.find((row) => row.teamId === "team-senior-3");
        expect(winner).toMatchObject({ won: 1, leaguePoints: 2 });
    });

    it("excludes appeal-pending results from the standings until decided", async () => {
        const rows = await getStandings("group-linked-senior");
        // Senior 1 beat senior 2 (counted) and senior 3 under appeal (not counted).
        expect(rows.find((row) => row.teamId === "team-senior-1")).toMatchObject({
            played: 1,
            won: 1,
            leaguePoints: 2,
            pendingAppeals: 1,
        });
        expect(rows.find((row) => row.teamId === "team-senior-3")?.pendingAppeals).toBe(1);
    });

    it("assigns standing zones by rank", async () => {
        const rows = await getStandings("group-linked-senior");
        expect(rows[0].zone).toBe("playoff");
        expect(rows[rows.length - 1].zone).toBe("relegation");
        const deciding = await getStandings("group-deciding");
        expect(deciding[0]).toMatchObject({
            teamId: "team-senior-1",
            leaguePoints: 2,
            zone: "champion",
        });
    });

    it("aggregates linked senior + U16 points per club", async () => {
        const rows = await getLinkedStandings("stage-linked-senior");
        expect(rows.map((row) => row.clubId)).toEqual(["club-3", "club-1", "club-2", "club-4"]);
        expect(rows.map((row) => row.leaguePoints)).toEqual([5, 5, 5, 2]);
        expect(rows[0].teamIds).toEqual(expect.arrayContaining(["team-senior-3", "team-u16-3"]));
        expect(await getLinkedStandings("stage-main-1")).toEqual([]);
    });

    it("supports national and international senior competitions without governorate or age group", async () => {
        const national = await getCompetitions({ scope: "national" });
        expect(national).toHaveLength(1);
        expect(national[0]).toMatchObject({
            ageGroup: null,
            governorateId: null,
            governorate: null,
        });

        const international = await getCompetitions({ scope: "international" });
        expect(international[0]).toMatchObject({
            ageGroup: null,
            governorate: null,
            nameEn: "Test International Cup",
        });

        const regional = await getCompetitions({ scope: "regional" });
        expect(regional.every((item) => item.governorate !== null)).toBe(true);
    });

    it("lists every team of a club across squads", async () => {
        const teams = await getClubTeams("club-1");
        expect(teams.map((team) => team.slug)).toEqual(
            expect.arrayContaining(["test-team-1", "test-club-1-senior", "test-club-1-u16"]),
        );
        expect(teams).toHaveLength(3);
    });

    it("filters news by competition and club", async () => {
        const byCompetition = await getNews({ competitionId: "comp-national" });
        expect(byCompetition.items.map((item) => item.id)).toEqual(["news-6"]);
        expect(byCompetition.items[0].club?.id).toBe("club-1");
        const byClub = await getNews({ clubId: "club-1" });
        expect(byClub.items.map((item) => item.id)).toEqual(["news-6", "news-1"]);
    });

    it("closes a fan poll exactly when the match starts", () => {
        const match = {
            id: "match-poll",
            groupId: "group-a",
            round: 1,
            homeTeamId: "team-1",
            awayTeamId: "team-2",
            venueId: null,
            venueName: null,
            startsAt: "2026-11-02T18:00:00+02:00",
            startsAtIsDateOnly: false,
            status: "scheduled" as const,
            statusNote: null,
            homeScore: null,
            awayScore: null,
            quarterScores: null,
            period: null,
            postponedTo: null,
            forfeitedByTeamId: null,
            sourceName: null,
            sourceUrl: null,
            updatedAt: "2026-11-02T10:00:00+02:00",
        };
        const poll = {
            id: "poll-1",
            matchId: "match-poll",
            question: "مين هيكسب؟",
            opensAt: "2026-11-01T10:00:00+02:00",
            homeVotes: 0,
            awayVotes: 0,
        };
        expect(isFanPollOpen(poll, match, new Date("2026-11-02T15:59:00Z"))).toBe(true);
        expect(isFanPollOpen(poll, match, new Date("2026-11-02T16:00:00Z"))).toBe(false);
        expect(
            isFanPollOpen(
                poll,
                { ...match, status: "live" as const },
                new Date("2026-11-02T15:00:00Z"),
            ),
        ).toBe(false);
    });
});
