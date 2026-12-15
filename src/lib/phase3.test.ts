import { describe, expect, it, vi } from "vitest";
import {
    currentStreak,
    getFeaturedPollMatch,
    getHeadToHead,
    getMatches,
    getStandings,
    getTeamStats,
    lastFive,
} from "@/lib/data";
import {
    isFollowing,
    parseFollows,
    toggleFollow,
    type FollowEntry,
} from "@/lib/follows";
import { demoSeedVotes, isPollOpen, parsePollVotes, pollPercentages } from "@/lib/poll";

// Same fixed clock as data.test.ts: November 2, 2026 at 12:00 in Cairo.
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

describe("form and streak", () => {
    it("keeps the last five results, oldest first", () => {
        expect(lastFive(["win", "loss", "win", "win", "loss", "win", "win"])).toEqual([
            "win",
            "win",
            "loss",
            "win",
            "win",
        ]);
        expect(lastFive([])).toEqual([]);
    });

    it("counts the current run from the latest result backwards", () => {
        expect(currentStreak(["loss", "win", "win", "win"])).toEqual({
            type: "win",
            count: 3,
        });
        expect(currentStreak(["win", "loss"])).toEqual({ type: "loss", count: 1 });
        expect(currentStreak([])).toBeNull();
    });

    it("adds form and streak to standings rows", async () => {
        const rows = await getStandings("group-a");
        const leader = rows.find((row) => row.teamId === "team-1");
        expect(leader?.form).toEqual(["win", "win"]);
        expect(leader?.streak).toEqual({ type: "win", count: 2 });
        const team2 = rows.find((row) => row.teamId === "team-2");
        expect(team2?.form).toEqual(["loss"]);
        expect(team2?.streak).toEqual({ type: "loss", count: 1 });
    });
});

describe("team stats and head-to-head", () => {
    it("derives team statistics from counted results only", async () => {
        const stats = await getTeamStats("team-1");
        expect(stats).toMatchObject({
            played: 2,
            won: 2,
            lost: 0,
            winPercentage: 100,
            scored: 148,
            conceded: 116,
            scoreDiff: 32,
            averageScored: 74,
            averageConceded: 58,
        });
        expect(stats.home).toEqual({ played: 2, won: 2, lost: 0 });
        expect(stats.biggestWin?.margin).toBe(18);
        expect(stats.biggestWin?.match.id).toBe("match-03");
    });

    it("returns zeros and nulls for a team with no counted games", async () => {
        const stats = await getTeamStats("team-unknown");
        expect(stats.played).toBe(0);
        expect(stats.winPercentage).toBeNull();
        expect(stats.biggestWin).toBeNull();
        expect(stats.streak).toBeNull();
    });

    it("summarises head-to-head meetings", async () => {
        const h2h = await getHeadToHead("team-intl-local", "team-foreign-1");
        expect(h2h).toMatchObject({
            played: 2,
            teamAWins: 1,
            teamBWins: 1,
            teamAPoints: 130,
            teamBPoints: 133,
        });
        // Most recent meeting first.
        expect(h2h.meetings.map((match) => match.id)).toEqual([
            "match-intl-2",
            "match-intl-1",
        ]);
    });

    it("reports no meetings honestly", async () => {
        const h2h = await getHeadToHead("team-1", "team-8");
        expect(h2h.played).toBe(0);
        expect(h2h.meetings).toEqual([]);
    });
});

describe("match centre filters", () => {
    it("filters by team ids, gender, scope and age group", async () => {
        const byTeams = await getMatches(
            { teamIds: ["team-1", "team-5"], status: ["finished"] },
            { limit: 50 },
        );
        expect(byTeams.items.map((match) => match.id).sort()).toEqual([
            "match-01",
            "match-03",
            "match-07",
        ]);

        const senior = await getMatches({ ageGroupCode: "senior" }, { limit: 50 });
        expect(
            senior.items.every((match) => match.competition.ageGroup === null),
        ).toBe(true);
        expect(senior.items.length).toBeGreaterThan(0);

        const international = await getMatches({ scope: "international" }, { limit: 50 });
        expect(international.items.map((match) => match.id).sort()).toEqual([
            "match-intl-1",
            "match-intl-2",
        ]);
    });
});

describe("fan poll (local demo)", () => {
    const match = { status: "scheduled", startsAt: "2026-11-02T18:00:00+02:00" };

    it("closes exactly at match start and for non-scheduled matches", () => {
        expect(isPollOpen(match, new Date("2026-11-02T15:59:00Z"))).toBe(true);
        expect(isPollOpen(match, new Date("2026-11-02T16:00:00Z"))).toBe(false);
        expect(
            isPollOpen({ ...match, status: "live" }, new Date("2026-11-02T10:00:00Z")),
        ).toBe(false);
    });

    it("percentages always sum to 100 and include my vote", () => {
        const before = pollPercentages("match-05", null);
        expect(before.home + before.away).toBe(100);
        const after = pollPercentages("match-05", "home");
        expect(after.home + after.away).toBe(100);
        expect(after.total).toBe(before.total + 1);
        expect(demoSeedVotes("match-05")).toEqual(demoSeedVotes("match-05"));
    });

    it("parses stored votes defensively", () => {
        expect(parsePollVotes(null)).toEqual([]);
        expect(parsePollVotes("not json")).toEqual([]);
        expect(
            parsePollVotes(
                JSON.stringify([
                    { matchId: "m1", side: "home", votedAt: "x" },
                    { matchId: "m2", side: "draw", votedAt: "x" },
                ]),
            ),
        ).toHaveLength(1);
    });

    it("picks a real upcoming match for the poll", async () => {
        const featured = await getFeaturedPollMatch(new Date("2026-11-02T10:00:00Z"));
        expect(featured).not.toBeNull();
        expect(featured?.status).toBe("scheduled");
        expect(Date.parse(featured!.startsAt)).toBeGreaterThan(
            Date.parse("2026-11-02T10:00:00Z"),
        );
    });
});

describe("following (device-local)", () => {
    const entry: FollowEntry = { kind: "club", id: "club-1", name: "نادي", slug: "club-1" };

    it("toggles follow state without mutating the list", () => {
        const added = toggleFollow([], entry);
        expect(isFollowing(added, "club", "club-1")).toBe(true);
        const removed = toggleFollow(added, entry);
        expect(removed).toEqual([]);
        expect(added).toHaveLength(1);
    });

    it("parses stored follows defensively and de-duplicates", () => {
        expect(parseFollows(null)).toEqual([]);
        expect(parseFollows("{}")).toEqual([]);
        const parsed = parseFollows(JSON.stringify([entry, entry, { kind: "x" }]));
        expect(parsed).toEqual([entry]);
    });
});
