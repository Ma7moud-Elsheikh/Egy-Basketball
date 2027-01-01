import { describe, expect, it } from "vitest";
import { getAdminSeed } from "@/lib/data";
import { computeStandings } from "@/lib/standings";
import type { Match, Team } from "@/types";
import {
    applyDelete,
    applyUpsert,
    deleteGuard,
    emptyOverlay,
    loadOverlay,
    mergeDataset,
    resetOverlay,
} from "./repository";
import { clubFormSchema, matchFormSchema, venueFormSchema } from "./schemas";
import type { AdminDataset } from "./types";

// Small hand-built fixture (not real data): three teams in one group.
//  m1: A beat B 80-70 (finished)
//  m2: C forfeited against B, recorded 20-0 (C gets forfeitPoints = 0)
//  m3: A beat C 90-60 but under appeal (excluded from the table)

const team = (id: string, name: string): Team => ({
    id,
    slug: id,
    name,
    nameEn: null,
    shortName: null,
    clubId: id === "team-a" ? "club-1" : null,
    country: null,
    squadLabel: null,
    logoUrl: null,
});

const match = (
    partial: Partial<Match> & Pick<Match, "id" | "homeTeamId" | "awayTeamId">,
): Match => ({
    groupId: "group-1",
    round: 1,
    venueId: null,
    venueName: null,
    startsAt: "2026-12-01T18:00:00+02:00",
    startsAtIsDateOnly: false,
    status: "finished",
    statusNote: null,
    homeScore: null,
    awayScore: null,
    quarterScores: null,
    period: null,
    postponedTo: null,
    forfeitedByTeamId: null,
    sourceName: null,
    sourceUrl: null,
    updatedAt: "2026-12-01T20:00:00+02:00",
    ...partial,
});

function seedDataset(): AdminDataset {
    return {
        governorates: [{ id: "gov-1", slug: "cairo", name: "القاهرة" }],
        competitions: [
            {
                id: "comp-1",
                slug: "comp-1",
                name: "بطولة تجريبية",
                nameEn: null,
                gender: "male",
                scope: "national",
                ageGroup: null,
                governorateId: null,
                logoUrl: null,
                description: null,
            },
            {
                id: "comp-empty",
                slug: "comp-empty",
                name: "بطولة فارغة",
                nameEn: null,
                gender: "female",
                scope: "national",
                ageGroup: null,
                governorateId: null,
                logoUrl: null,
                description: null,
            },
        ],
        seasons: [
            {
                id: "season-1",
                competitionId: "comp-1",
                label: "2026/2027",
                startDate: null,
                endDate: null,
                isCurrent: true,
            },
        ],
        stages: [
            {
                id: "stage-1",
                seasonId: "season-1",
                name: "الدور الأول",
                type: "league",
                order: 1,
                scoringRules: {
                    winPoints: 2,
                    lossPoints: 1,
                    forfeitPoints: 0,
                    awardedWinPoints: 2,
                    awardedLossPoints: 1,
                },
                tieBreakers: [
                    "league_points",
                    "head_to_head",
                    "wins",
                    "score_diff",
                    "scored",
                    "name",
                ],
                linkedStageId: null,
            },
        ],
        groups: [
            {
                id: "group-1",
                stageId: "stage-1",
                name: "المجموعة الأولى",
                order: 1,
                zones: [{ kind: "champion", fromRank: 1, toRank: 1, label: null }],
                isProvisional: true,
                notes: [],
            },
        ],
        participations: ["team-a", "team-b", "team-c"].map((teamId) => ({
            id: `part-${teamId}`,
            groupId: "group-1",
            teamId,
        })),
        clubs: [
            {
                id: "club-1",
                slug: "club-1",
                name: "نادي تجريبي",
                nameIsRecorded: true,
                regionLabel: null,
                declaredTeamCount: null,
                nameEn: null,
                governorateId: "gov-1",
                city: null,
                description: null,
                logoUrl: null,
            },
        ],
        teams: [team("team-a", "فريق أ"), team("team-b", "فريق ب"), team("team-c", "فريق ج")],
    venues: [
        {
            id: "venue-1",
            slug: "cairo-hall",
            name: "صالة القاهرة",
            address: "شارع الاستاد",
            area: "مدينة نصر",
            governorateId: "gov-1",
            latitude: 30.05,
            longitude: 31.32,
            mapUrl: "https://maps.example.com/hall",
            imageUrl: "/images/venues/hall.webp",
            description: "صالة مغطاة",
            capacity: 5000,
            courtType: "indoor",
            surface: "باركيه خشبي",
            facilities: ["موقف سيارات", "غرف ملابس"],
            openingHours: "يوميًا 9 صباحًا - 11 مساءً",
        },
    ],
        matches: [
            match({
                id: "m1",
                homeTeamId: "team-a",
                awayTeamId: "team-b",
                venueId: "venue-1",
                homeScore: 80,
                awayScore: 70,
            }),
            match({
                id: "m2",
                homeTeamId: "team-b",
                awayTeamId: "team-c",
                status: "forfeit",
                homeScore: 20,
                awayScore: 0,
                forfeitedByTeamId: "team-c",
                startsAt: "2026-12-02T18:00:00+02:00",
            }),
            match({
                id: "m3",
                homeTeamId: "team-a",
                awayTeamId: "team-c",
                status: "appeal_pending",
                homeScore: 90,
                awayScore: 60,
                startsAt: "2026-12-03T18:00:00+02:00",
            }),
        ],
        newsCategories: [{ id: "cat-1", slug: "cat-1", name: "أخبار" }],
        news: [
            {
                id: "news-1",
                slug: "news-1",
                title: "خبر تجريبي",
                excerpt: "ملخص",
                body: null,
                categoryId: "cat-1",
                competitionId: "comp-1",
                clubId: null,
                teamId: null,
                imageUrl: null,
                publishedAt: "2026-12-01T10:00:00+02:00",
                sourceName: null,
                sourceUrl: null,
            },
        ],
    };
}

function standingsOf(dataset: AdminDataset) {
    return computeStandings({
        group: dataset.groups[0],
        stage: dataset.stages[0],
        participations: dataset.participations,
        matches: dataset.matches,
        teams: dataset.teams,
    });
}

describe("mergeDataset + overlay mutations", () => {
    it("adds a new entity, updates a seed entity in place, and deletes a seed entity", () => {
        const seed = seedDataset();
        let overlay = emptyOverlay();
        overlay = applyUpsert(overlay, "teams", team("team-d", "فريق د"), "فريق د");
        overlay = applyUpsert(
            overlay,
            "teams",
            { ...seed.teams[0], name: "فريق أ المعدّل" },
            "فريق أ المعدّل",
            { isNew: false },
        );
        overlay = applyDelete(overlay, "news", "news-1", "خبر تجريبي");

        const merged = mergeDataset(seed, overlay);
        expect(merged.teams.map((t) => t.id)).toEqual(["team-a", "team-b", "team-c", "team-d"]);
        expect(merged.teams[0].name).toBe("فريق أ المعدّل");
        expect(merged.news).toEqual([]);
        // Untouched collections pass through, seed itself is not mutated.
        expect(merged.matches).toHaveLength(3);
        expect(seed.teams[0].name).toBe("فريق أ");
        expect(seed.news).toHaveLength(1);

        // Activity is newest-first with the right actions.
        expect(overlay.activity.map((entry) => entry.action)).toEqual([
            "delete",
            "update",
            "create",
        ]);
        expect(overlay.activity[0]).toMatchObject({ collection: "news", entityId: "news-1" });
    });

    it("upserting a deleted entity lifts the tombstone", () => {
        const seed = seedDataset();
        let overlay = applyDelete(emptyOverlay(), "news", "news-1", "خبر تجريبي");
        expect(mergeDataset(seed, overlay).news).toEqual([]);
        overlay = applyUpsert(overlay, "news", seed.news[0], "خبر تجريبي", { isNew: false });
        expect(mergeDataset(seed, overlay).news.map((n) => n.id)).toEqual(["news-1"]);
    });

    it("reset discards every edit and logs a single reset entry", () => {
        const seed = seedDataset();
        let overlay = applyUpsert(emptyOverlay(), "teams", team("team-d", "فريق د"), "فريق د");
        overlay = applyDelete(overlay, "news", "news-1", "خبر تجريبي");
        expect(mergeDataset(seed, overlay)).not.toEqual(seed);

        const reset = resetOverlay();
        expect(mergeDataset(seed, reset)).toEqual(seed);
        expect(reset.activity).toHaveLength(1);
        expect(reset.activity[0]).toMatchObject({ action: "reset", collection: null });
    });

    it("loadOverlay is server-safe (empty overlay without a window)", () => {
        expect(loadOverlay()).toEqual(emptyOverlay());
    });
});

describe("deleteGuard", () => {
    const dataset = seedDataset();

    it("blocks deleting entities that still have references, with an Arabic reason", () => {
        const cases: [Parameters<typeof deleteGuard>[1], string][] = [
            ["competitions", "comp-1"], // has a season (+ news)
            ["seasons", "season-1"], // has a stage
            ["stages", "stage-1"], // has a group
            ["groups", "group-1"], // has matches + participations
            ["clubs", "club-1"], // has a team
            ["teams", "team-a"], // has matches + participation
            ["newsCategories", "cat-1"], // has news
            ["governorates", "gov-1"], // has a club
            ["participations", "part-team-a"], // team has matches in the group
            ["venues", "venue-1"], // match m1 is played there
        ];
        for (const [collection, id] of cases) {
            const result = deleteGuard(dataset, collection, id);
            expect(result.ok, `${collection}/${id}`).toBe(false);
            expect(result.reason).toBeTruthy();
        }
    });

    it("allows deleting unreferenced entities and blocks unknown ids", () => {
        expect(deleteGuard(dataset, "competitions", "comp-empty").ok).toBe(true);
        expect(deleteGuard(dataset, "matches", "m1").ok).toBe(true);
        expect(deleteGuard(dataset, "news", "news-1").ok).toBe(true);
        expect(deleteGuard(dataset, "teams", "team-missing").ok).toBe(false);
        const unlinked: AdminDataset = {
            ...dataset,
            venues: [{ ...dataset.venues[0], id: "venue-2" }],
        };
        expect(deleteGuard(unlinked, "venues", "venue-2").ok).toBe(true);
    });
});

describe("matchFormSchema", () => {
    const valid = {
        groupId: "group-1",
        homeTeamId: "team-a",
        awayTeamId: "team-b",
        startsAt: "2026-12-10T18:00:00+02:00",
        status: "finished" as const,
        homeScore: 80,
        awayScore: 70,
    };

    it("accepts a valid finished match", () => {
        expect(matchFormSchema.safeParse(valid).success).toBe(true);
    });

    it("rejects the same team on both sides", () => {
        const result = matchFormSchema.safeParse({ ...valid, awayTeamId: "team-a" });
        expect(result.success).toBe(false);
    });

    it("rejects a draw and a finished match without scores", () => {
        expect(matchFormSchema.safeParse({ ...valid, awayScore: 80 }).success).toBe(false);
        expect(
            matchFormSchema.safeParse({ ...valid, homeScore: null, awayScore: null }).success,
        ).toBe(false);
    });

    it("rejects a forfeit without the forfeiting team, or with a third team", () => {
        const forfeit = { ...valid, status: "forfeit" as const, homeScore: 20, awayScore: 0 };
        expect(matchFormSchema.safeParse(forfeit).success).toBe(false);
        expect(matchFormSchema.safeParse({ ...forfeit, forfeitedByTeamId: "team-c" }).success).toBe(
            false,
        );
        expect(matchFormSchema.safeParse({ ...forfeit, forfeitedByTeamId: "team-b" }).success).toBe(
            true,
        );
    });

    it("requires a note or a new time for a postponement, and no score before it is played", () => {
        const postponed = {
            ...valid,
            status: "postponed" as const,
            homeScore: null,
            awayScore: null,
        };
        expect(matchFormSchema.safeParse(postponed).success).toBe(false);
        expect(
            matchFormSchema.safeParse({ ...postponed, statusNote: "تأجيل لظروف الملعب" }).success,
        ).toBe(true);
        expect(matchFormSchema.safeParse({ ...valid, status: "scheduled" }).success).toBe(false);
    });
});

describe("standings recompute after an admin edit", () => {
    it("counts forfeit as 0 and excludes appeal-pending, before and after the edit", () => {
        const seed = seedDataset();
        const before = standingsOf(seed);
        const rowOf = (rows: typeof before, teamId: string) =>
            rows.find((row) => row.teamId === teamId)!;

        // Before: B 3 pts (loss 1 + forfeit win 2), A 2, C 0 (forfeit = 0,
        // not the loss point). The appeal match counts for nobody.
        expect(before.map((row) => row.teamId)).toEqual(["team-b", "team-a", "team-c"]);
        expect(rowOf(before, "team-c")).toMatchObject({
            played: 1,
            lost: 1,
            forfeits: 1,
            leaguePoints: 0,
            pendingAppeals: 1,
        });
        expect(rowOf(before, "team-a")).toMatchObject({ played: 1, pendingAppeals: 1 });

        // Admin corrects m2: it was actually played, C won 60-55.
        const corrected = {
            ...seed.matches[1],
            status: "finished" as const,
            homeScore: 55,
            awayScore: 60,
            forfeitedByTeamId: null,
        };
        const overlay = applyUpsert(emptyOverlay(), "matches", corrected, "تصحيح نتيجة", {
            isNew: false,
        });
        const after = standingsOf(mergeDataset(seed, overlay));

        // After: all on 2 pts — A (1 win, diff +10), C (1 win, diff +5),
        // B (0 wins, two loss points) — order flips, appeal still excluded.
        expect(after.map((row) => row.teamId)).toEqual(["team-a", "team-c", "team-b"]);
        expect(rowOf(after, "team-c")).toMatchObject({
            played: 1,
            won: 1,
            forfeits: 0,
            leaguePoints: 2,
            pendingAppeals: 1,
        });
        expect(rowOf(after, "team-b")).toMatchObject({ played: 2, won: 0, leaguePoints: 2 });
        expect(rowOf(after, "team-a").zone).toBe("champion");
    });
});

describe("getAdminSeed", () => {
    it("returns exactly the editable collections, with venues and no people", async () => {
        const seed = await getAdminSeed();
        expect(Object.keys(seed).sort()).toEqual(
            [
                "clubs",
                "competitions",
                "governorates",
                "groups",
                "matches",
                "news",
                "newsCategories",
                "participations",
                "seasons",
                "stages",
                "teams",
                "venues",
            ].sort(),
        );
        expect(seed.teams.length).toBeGreaterThan(0);
        expect(seed.matches.length).toBeGreaterThan(0);
        expect(seed.venues.length).toBeGreaterThan(0);
    });
});

describe("venueFormSchema", () => {
    const valid = { name: "صالة القاهرة", slug: "cairo-hall", governorateId: "gov-1" };

    it("accepts a venue with only the required fields (optionals stay optional)", () => {
        expect(venueFormSchema.safeParse(valid).success).toBe(true);
        expect(
            venueFormSchema.safeParse({
                ...valid,
                address: "",
                latitude: null,
                longitude: null,
                capacity: null,
                courtType: null,
            }).success,
        ).toBe(true);
    });

    it("requires a governorate (venues.governorate_id is NOT NULL)", () => {
        expect(venueFormSchema.safeParse({ ...valid, governorateId: "" }).success).toBe(false);
    });

    it("requires coordinates as a pair, in range", () => {
        expect(venueFormSchema.safeParse({ ...valid, latitude: 30.05 }).success).toBe(false);
        expect(venueFormSchema.safeParse({ ...valid, longitude: 31.32 }).success).toBe(false);
        expect(
            venueFormSchema.safeParse({ ...valid, latitude: 30.05, longitude: 31.32 }).success,
        ).toBe(true);
        expect(
            venueFormSchema.safeParse({ ...valid, latitude: 91, longitude: 31.32 }).success,
        ).toBe(false);
    });

    it("rejects a negative capacity and an unknown court type", () => {
        expect(venueFormSchema.safeParse({ ...valid, capacity: -1 }).success).toBe(false);
        expect(venueFormSchema.safeParse({ ...valid, courtType: "roof" }).success).toBe(false);
    });
});

describe("device image upload values", () => {
    it("rejects data-url logos (images are URLs only) and junk", () => {
        const base = { name: "نادي", slug: "club-x" };
        expect(
            clubFormSchema.safeParse({ ...base, logoUrl: "data:image/webp;base64,UklGRg==" })
                .success,
        ).toBe(false);
        expect(
            clubFormSchema.safeParse({ ...base, logoUrl: "data:text/html;base64,PHNjcmlwdD4=" })
                .success,
        ).toBe(false);
        expect(
            clubFormSchema.safeParse({ ...base, logoUrl: "https://example.com/logo.webp" }).success,
        ).toBe(true);
    });
});
