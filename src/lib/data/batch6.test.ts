import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { computeStandings } from "@/lib/standings";
import type { Group, Match, Stage, Team, TeamParticipationView } from "@/types";
import { cleanTeamName } from "./adapter";
import { dedupeAndRankParticipations, getVenueMatchSummary } from "@/lib/data";

// Batch 6 (2026-12-26): standings single display source, forfeit points
// explanation data, team snapshot de-duplication, venue counter/tab query,
// canonical team-name spellings. Clock fixed like data.test.ts.
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

const team = (id: string, name: string): Team => ({
    id,
    slug: id,
    name,
    nameEn: null,
    shortName: null,
    clubId: null,
    country: null,
    squadLabel: null,
    logoUrl: null,
});

describe("standings: known sample with a forfeit (hand-checked)", () => {
    // A beats B 90-50 (+40), C beats B 80-30, B forfeits against A (0-20),
    // A beats C 70-60. Points: win 2, ordinary loss 1, forfeit 0.
    // A: played 3, won 3, diff +40+20+10=+70, points 6.
    // C: played 2, won 1, lost 1, diff +50-10=+40, points 3.
    // B: played 3, lost 3 (1 forfeit), diff -40-50-20=-110, points 1+1+0=2.
    const group: Group = {
        id: "g1",
        stageId: "s1",
        name: "المجموعة 1",
        order: 1,
        zones: [],
        isProvisional: false,
        notes: [],
    };
    const stage: Stage = {
        id: "s1",
        seasonId: "season1",
        name: "الدوري",
        type: "league",
        order: 1,
        scoringRules: {
            winPoints: 2,
            lossPoints: 1,
            forfeitPoints: 0,
            awardedWinPoints: 2,
            awardedLossPoints: 1,
        },
        tieBreakers: ["league_points", "head_to_head", "score_diff", "name"],
        linkedStageId: null,
    };
    const match = (
        id: string,
        homeTeamId: string,
        awayTeamId: string,
        homeScore: number,
        awayScore: number,
        status: Match["status"] = "finished",
        forfeitedByTeamId: string | null = null,
    ): Match => ({
        id,
        groupId: "g1",
        round: null,
        homeTeamId,
        awayTeamId,
        venueId: null,
        venueName: null,
        startsAt: `2026-11-0${id.slice(-1)}T18:00:00+02:00`,
        startsAtIsDateOnly: false,
        status,
        statusNote: null,
        homeScore,
        awayScore,
        quarterScores: null,
        period: null,
        postponedTo: null,
        forfeitedByTeamId,
        sourceName: null,
        sourceUrl: null,
        updatedAt: "2026-11-02T10:00:00Z",
    });

    it("computes points and diffs exactly, forfeit = 0 not the loss point", () => {
        const rows = computeStandings({
            group,
            stage,
            participations: ["a", "b", "c"].map((teamId) => ({
                id: `p-${teamId}`,
                groupId: "g1",
                teamId,
            })),
            matches: [
                match("m1", "a", "b", 90, 50),
                match("m2", "c", "b", 80, 30),
                match("m3", "b", "a", 0, 20, "forfeit", "b"),
                match("m4", "a", "c", 70, 60),
            ],
            teams: [team("a", "الأهلي"), team("b", "الزمالك"), team("c", "الجزيرة")],
        });

        expect(rows.map((row) => row.teamId)).toEqual(["a", "c", "b"]);
        expect(rows[0]).toMatchObject({ played: 3, won: 3, scoreDiff: 70, leaguePoints: 6 });
        expect(rows[1]).toMatchObject({
            played: 2,
            won: 1,
            lost: 1,
            scoreDiff: 40,
            leaguePoints: 3,
        });
        expect(rows[2]).toMatchObject({
            played: 3,
            lost: 3,
            forfeits: 1,
            scoreDiff: -110,
            leaguePoints: 2,
        });
        // Every counted match distributes win+loss points, except a forfeit
        // match distributes win+forfeit points: 3+3+2+3 = 11.
        expect(rows.reduce((sum, row) => sum + row.leaguePoints, 0)).toBe(11);
    });
});

describe("canonical team-name spellings", () => {
    it("unifies hamza variants and squad-suffix spacing, keeps squads distinct", () => {
        expect(cleanTeamName("الاهلي")).toBe("الأهلي");
        expect(cleanTeamName("الاهلي (ب)")).toBe("الأهلي (ب)");
        expect(cleanTeamName("الأهلي")).toBe("الأهلي");
        expect(cleanTeamName("مصر للتامين")).toBe("مصر للتأمين");
        expect(cleanTeamName("الزهور ( ب )")).toBe("الزهور (ب)");
        expect(cleanTeamName("السكة الحديد(أ)")).toBe("السكة الحديد (أ)");
        expect(cleanTeamName("الجزيرة (أ)")).not.toBe(cleanTeamName("الجزيرة (ب)"));
        expect(cleanTeamName("6 أكتوبر")).toBe("6 أكتوبر");
    });
});

describe("participations de-duplication and ranking", () => {
    const entry = (
        id: string,
        competition: Partial<TeamParticipationView["competition"]>,
        stageType: Stage["type"],
        groupId: string,
    ): TeamParticipationView => ({
        id,
        competition: {
            id: "comp-1",
            slug: "comp-1",
            name: "دوري المرتبط رجال",
            nameEn: null,
            gender: "male",
            scope: "national",
            ageGroup: null,
            governorateId: null,
            logoUrl: null,
            description: null,
            ...competition,
        },
        season: {
            id: "season-1",
            competitionId: competition.id ?? "comp-1",
            label: "2026/2027",
            startDate: null,
            endDate: null,
            isCurrent: true,
        },
        stage: {
            id: `stage-${groupId}`,
            seasonId: "season-1",
            name: id,
            type: stageType,
            order: 1,
            scoringRules: {
                winPoints: 2,
                lossPoints: 1,
                forfeitPoints: 0,
                awardedWinPoints: 2,
                awardedLossPoints: 1,
            },
            tieBreakers: ["league_points"],
            linkedStageId: null,
        },
        group: {
            id: groupId,
            stageId: `stage-${groupId}`,
            name: "المجموعة الرئيسية",
            order: 1,
            zones: [],
            isProvisional: false,
            notes: [],
        },
    });

    it("collapses one competition's stages to its most-played table and ranks senior first", () => {
        const items = [
            // Youth competition that used to sort first alphabetically.
            entry(
                "u14",
                {
                    id: "comp-u14",
                    name: "ترتيب نهائيات دوري السوبر ناشئات تحت 14 سنة",
                    gender: "female",
                    ageGroup: { code: "u14", label: "تحت 14 سنة" },
                },
                "group_stage",
                "g-u14",
            ),
            entry("preliminary", {}, "league", "g-pre"),
            entry("quarter", {}, "league", "g-qf"),
            entry("final-1", {}, "knockout", "g-f1"),
            entry("final-2", {}, "knockout", "g-f2"),
            entry("league", {}, "league", "g-league"),
        ];
        const played = new Map([
            ["g-u14", 0],
            ["g-pre", 5],
            ["g-qf", 9],
            ["g-f1", 2],
            ["g-f2", 1],
            ["g-league", 6],
        ]);

        const ranked = dedupeAndRankParticipations(items, played);
        expect(ranked).toHaveLength(2);
        expect(ranked[0].competition.name).toBe("دوري المرتبط رجال");
        expect(ranked[0].group.id).toBe("g-qf");
        expect(ranked[1].competition.id).toBe("comp-u14");
    });
});

describe("venue counter and tabs share one query", () => {
    it("counts upcoming exactly as the tab lists them (mock venue-1)", async () => {
        // venue-1: 3 finished + 1 cancelled in 3 days.
        const summary = await getVenueMatchSummary("venue-1");
        expect(summary.counts).toEqual({ total: 4, upcoming: 1, results: 3, disrupted: 1, awaiting: 0 });
        expect(summary.upcoming.map((match) => match.id)).toEqual(["match-10"]);
        expect(summary.counts.upcoming).toBe(summary.upcoming.length);
        expect(summary.counts.results).toBe(summary.results.length);
    });

    it("includes live, scheduled and postponed from today (mock venue-3)", async () => {
        // venue-3: live today, postponed tomorrow, scheduled in 2 days.
        const summary = await getVenueMatchSummary("venue-3");
        expect(summary.counts).toEqual({ total: 3, upcoming: 3, results: 0, disrupted: 1, awaiting: 0 });
        expect(summary.upcoming.map((match) => match.id)).toEqual([
            "match-04",
            "match-09",
            "match-06",
        ]);
    });

    it("returns zeros for an unknown venue", async () => {
        const summary = await getVenueMatchSummary("venue-xyz");
        expect(summary.counts).toEqual({ total: 0, upcoming: 0, results: 0, disrupted: 0, awaiting: 0 });
    });
});

describe("standings single display source", () => {
    it("no page or component imports the published standings tables", () => {
        const roots = ["src/app", "src/components"];
        const offenders: string[] = [];
        const walk = (dir: string) => {
            for (const entry of readdirSync(dir, { withFileTypes: true })) {
                const path = join(dir, entry.name);
                if (entry.isDirectory()) walk(path);
                else if (/\.(ts|tsx)$/.test(entry.name)) {
                    const text = readFileSync(path, "utf8");
                    if (
                        text.includes("published-standings") ||
                        text.includes("publishedStandings")
                    ) {
                        offenders.push(path);
                    }
                }
            }
        };
        for (const root of roots) walk(join(process.cwd(), root));
        expect(offenders).toEqual([]);
    });
});
