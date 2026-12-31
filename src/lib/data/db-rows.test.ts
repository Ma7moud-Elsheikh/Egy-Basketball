import { describe, expect, it, vi } from "vitest";

import { datasetFromDbRows, type DbRows } from "./db-rows";
import {
    createInFlightDeduper,
    loadPublicDataset,
    PUBLIC_DATASET_CACHE_LIFE,
    PUBLIC_DATASET_RETRY_CACHE_LIFE,
} from "./db-source";
import { buildStore } from "./store";

// The data layer reads the clock through "@/lib/time", which needs the
// Next.js runtime (same stub as data.test.ts).
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

/** A minimal but complete seeded database, one row per table. */
function minimalRows(): DbRows {
    return {
        governorates: [{ id: "gov-1", slug: "cairo", name: "القاهرة" }],
        ageGroups: [{ code: "u16", label: "تحت 16 سنة" }],
        clubs: [
            {
                id: "club-1",
                slug: "club-1",
                // Flattened source-card name, as the seed stored it.
                name: "الزمالك الجيزة 9 فريق",
                nameIsRecorded: true,
                regionLabel: null,
                declaredTeamCount: null,
                nameEn: null,
                governorateId: null,
                city: null,
                description: null,
                logoUrl: null,
            },
        ],
        teams: [
            {
                id: "team-1",
                slug: "t-zamalek",
                name: "الزمالك",
                nameEn: null,
                shortName: null,
                clubId: "club-1",
                country: null,
                squadLabel: null,
                logoUrl: null,
            },
            {
                id: "team-2",
                slug: "t-zamalek",
                name: "الزمالك (ب)",
                nameEn: null,
                shortName: null,
                clubId: "club-1",
                country: null,
                squadLabel: null,
                logoUrl: null,
            },
        ],
        venues: [
            {
                id: "venue-1",
                slug: "venue-1",
                name: "صالة الاختبار",
                address: null,
                area: null,
                governorateId: "gov-1",
                latitude: null,
                longitude: null,
                mapUrl: null,
                imageUrl: null,
                description: null,
                capacity: null,
                courtType: null,
                surface: null,
                facilities: null,
                openingHours: null,
            },
        ],
        competitions: [
            {
                id: "comp-1",
                slug: "comp-1",
                name: "بطولة الاختبار — النتائج والترتيب",
                nameEn: null,
                gender: "male",
                scope: "national",
                ageGroupCode: "u16",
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
                tieBreakers: ["league_points", "name"],
                linkedStageId: null,
            },
        ],
        groups: [
            {
                id: "group-1",
                stageId: "stage-1",
                name: "المجموعة الرئيسية",
                order: 1,
                zones: [],
                isProvisional: false,
                notes: [],
            },
        ],
        participations: [
            { id: "part-1", groupId: "group-1", teamId: "team-1" },
            { id: "part-2", groupId: "group-1", teamId: "team-2" },
        ],
        matches: [
            {
                id: "match-1",
                groupId: "group-1",
                round: 1,
                homeTeamId: "team-1",
                awayTeamId: "team-2",
                venueId: "venue-1",
                venueName: null,
                // Cairo midnight (22:00 UTC the day before): date-only.
                startsAt: new Date("2026-11-29T22:00:00Z"),
                startsAtIsDateOnly: false,
                status: "finished",
                statusNote: null,
                homeScore: 70,
                awayScore: 60,
                quarterScores: null,
                period: null,
                postponedTo: null,
                forfeitedByTeamId: null,
                sourceName: null,
                sourceUrl: null,
            },
        ],
        persons: [
            { id: "person-public", displayName: "لاعب ظاهر" },
            { id: "person-hidden", displayName: "لاعب قاصر مخفي" },
            { id: "person-coach", displayName: "مدرب ظاهر" },
        ],
        rosterEntries: [
            {
                id: "roster-1",
                seasonId: "season-1",
                teamId: "team-1",
                personId: "person-public",
                jerseyNumber: 7,
                position: "center",
                isPublic: true,
            },
            {
                id: "roster-2",
                seasonId: "season-1",
                teamId: "team-1",
                personId: "person-hidden",
                jerseyNumber: 9,
                position: null,
                isPublic: false,
            },
        ],
        coachAssignments: [
            {
                id: "coach-1",
                seasonId: "season-1",
                teamId: "team-1",
                personId: "person-coach",
                role: "head",
            },
        ],
        newsCategories: [{ id: "cat-1", slug: "general", name: "عام" }],
        newsArticles: [
            {
                id: "news-1",
                slug: "news-1",
                title: "خبر الاختبار",
                excerpt: "ملخص",
                body: "نص",
                categoryId: "cat-1",
                competitionId: "comp-1",
                clubId: null,
                teamId: null,
                imageUrl: "https://egybasketball.com/old.jpg",
                publishedAt: new Date("2026-12-17T07:00:00Z"),
                sourceName: null,
                sourceUrl: null,
            },
        ],
    };
}

describe("datasetFromDbRows", () => {
    it("rebuilds the raw shape and applies the same display fixes as local", () => {
        const dataset = datasetFromDbRows(minimalRows());

        // Club card name split back into name + region + team count.
        expect(dataset.clubs[0]).toMatchObject({
            name: "الزمالك",
            regionLabel: "الجيزة",
            declaredTeamCount: 9,
        });
        // Competition SEO suffix trimmed, age group joined by code.
        expect(dataset.competitions[0].name).toBe("بطولة الاختبار");
        expect(dataset.competitions[0].ageGroup).toEqual({
            code: "u16",
            label: "تحت 16 سنة",
        });
        // Duplicated team slugs fall back to the unique team id.
        expect(dataset.teams.map((team) => team.slug)).toEqual(["team-1", "team-2"]);
        // Empty venue address stored as null comes back as a string.
        expect(dataset.venues[0].address).toBe("");
        // The seeded external news image is never hot-linked.
        expect(dataset.news[0].imageUrl ?? "").not.toContain("egybasketball.com");
    });

    it("keeps a Cairo-midnight match date-only after the timestamptz round trip", () => {
        const dataset = datasetFromDbRows(minimalRows());
        expect(dataset.matches[0].startsAt).toBe("2026-11-30T00:00:00+02:00");
        expect(dataset.matches[0].startsAtIsDateOnly).toBe(true);
        // Audit updatedAt is not selected; startsAt stands in (the
        // field is not rendered publicly — see db-rows.ts).
        expect(dataset.matches[0].updatedAt).toBe(dataset.matches[0].startsAt);
        expect(dataset.news[0].publishedAt).toBe("2026-12-17T09:00:00+02:00");
    });

    it("keeps a summer (DST) midnight date-only, like the snapshot does", () => {
        const rows = minimalRows();
        // 2026-09-30T00:00:00+02:00 in the snapshot; true Cairo time
        // that day is +03:00, which would read 01:00 and lose the flag.
        rows.matches[0] = {
            ...rows.matches[0],
            startsAt: new Date("2026-09-29T22:00:00Z"),
        };
        const dataset = datasetFromDbRows(rows);
        expect(dataset.matches[0].startsAt).toBe("2026-09-30T00:00:00+02:00");
        expect(dataset.matches[0].startsAtIsDateOnly).toBe(true);
    });

    it("honours a dashboard-written date-only flag and local news image", () => {
        const rows = minimalRows();
        rows.matches[0] = {
            ...rows.matches[0],
            startsAt: new Date("2026-11-30T16:00:00Z"),
            startsAtIsDateOnly: true,
        };
        rows.newsArticles[0] = { ...rows.newsArticles[0], imageUrl: "/images/news/x.jpg" };
        const dataset = datasetFromDbRows(rows);
        expect(dataset.matches[0].startsAtIsDateOnly).toBe(true);
        expect(dataset.news[0].imageUrl).toBe("/images/news/x.jpg");
    });

    it("prefers dashboard-written club region columns over name parsing", () => {
        const rows = minimalRows();
        rows.clubs[0] = {
            ...rows.clubs[0],
            name: "الزمالك",
            regionLabel: "القاهرة",
            declaredTeamCount: 12,
        };
        const dataset = datasetFromDbRows(rows);
        expect(dataset.clubs[0]).toMatchObject({
            name: "الزمالك",
            regionLabel: "القاهرة",
            declaredTeamCount: 12,
        });
    });

    it("never exposes non-public players or their persons", () => {
        const dataset = datasetFromDbRows(minimalRows());
        expect(dataset.roster.map((entry) => entry.personId)).toEqual(["person-public"]);
        expect(dataset.people.map((person) => person.id).sort()).toEqual([
            "person-coach",
            "person-public",
        ]);
        const store = buildStore(dataset, "database");
        expect(store.publicRoster).toHaveLength(1);
        expect(store.availability()).toMatchObject({
            origin: "database",
            hasPlayers: true,
            hasCoaches: true,
        });
    });

    // Soft-deleted rows are filtered in SQL (deletedAt is null in
    // fetchDbRows) and never reach this module, so these tests
    // simulate a deleted row by omitting it, exactly as the query
    // would. Dependents of a missing parent must still drop here.
    it("drops rows whose required parent is gone (deleted in SQL)", () => {
        const rows = minimalRows();
        rows.teams = rows.teams.filter((team) => team.id !== "team-2");
        rows.newsArticles = [];
        const dataset = datasetFromDbRows(rows);
        expect(dataset.teams.map((team) => team.id)).toEqual(["team-1"]);
        // The match and participation of the deleted team go with it.
        expect(dataset.matches).toEqual([]);
        expect(dataset.participations.map((item) => item.teamId)).toEqual(["team-1"]);
        expect(dataset.news).toEqual([]);
    });

    it("nulls optional references to deleted rows instead of breaking views", () => {
        const rows = minimalRows();
        // A second, living club keeps the core tables non-empty.
        rows.clubs = [{ ...rows.clubs[0], id: "club-2", slug: "club-2", name: "الأهلي" }];
        rows.venues = [];
        const dataset = datasetFromDbRows(rows);
        expect(dataset.clubs.map((club) => club.id)).toEqual(["club-2"]);
        expect(dataset.teams.every((team) => team.clubId === null)).toBe(true);
        expect(dataset.matches[0].venueId).toBeNull();
        // Building every view must not throw.
        const store = buildStore(dataset, "database");
        expect(store.buildMatchView(dataset.matches[0]).venue).toBeNull();
        expect(store.buildTeamView(dataset.teams[0]).club).toBeNull();
    });

    it("throws on an unseeded database so the caller falls back to local", () => {
        const rows = minimalRows();
        rows.matches = [];
        expect(() => datasetFromDbRows(rows)).toThrow(/empty core table/);
    });
});

describe("loadPublicDataset fallback", () => {
    it("serves local without touching the database during build", async () => {
        const fetchRows = vi.fn(async () => minimalRows());
        const result = await loadPublicDataset({
            isBuild: () => true,
            isConfigured: () => true,
            fetchRows,
        });
        expect(result).toEqual({ origin: "local", reason: "build" });
        expect(fetchRows).not.toHaveBeenCalled();
    });

    it("serves local without touching the database when not configured", async () => {
        const fetchRows = vi.fn(async () => minimalRows());
        const result = await loadPublicDataset({
            isConfigured: () => false,
            fetchRows,
        });
        expect(result).toEqual({ origin: "local", reason: "not-configured" });
        expect(fetchRows).not.toHaveBeenCalled();
    });

    it("serves the database dataset when the load succeeds", async () => {
        const result = await loadPublicDataset({
            isConfigured: () => true,
            fetchRows: async () => minimalRows(),
        });
        expect(result.origin).toBe("database");
        if (result.origin === "database") {
            expect(result.dataset.clubs).toHaveLength(1);
            expect(result.loadedAt).toBeGreaterThan(0);
        }
    });

    it("falls back to local when the database throws", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const result = await loadPublicDataset({
            isConfigured: () => true,
            fetchRows: async () => {
                throw new Error("connection refused postgres://user:secret@host/db");
            },
        });
        expect(result).toEqual({ origin: "local", reason: "unavailable" });
        // The warning must never carry the error message (it can embed
        // connection details); only the error name is logged.
        expect(JSON.stringify(warn.mock.calls)).not.toContain("secret");
        warn.mockRestore();
    });

    it("falls back to local when the database is too slow", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const result = await loadPublicDataset({
            isConfigured: () => true,
            timeoutMs: 10,
            fetchRows: () => new Promise<DbRows>(() => {}),
        });
        expect(result).toEqual({ origin: "local", reason: "unavailable" });
        warn.mockRestore();
    });

    it("falls back to local when the database is unseeded", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const rows = minimalRows();
        rows.clubs = [];
        const result = await loadPublicDataset({
            isConfigured: () => true,
            fetchRows: async () => rows,
        });
        expect(result).toEqual({ origin: "local", reason: "unavailable" });
        warn.mockRestore();
    });
});

describe("public dataset cache lifetimes (Neon transfer guard)", () => {
    it("revalidates a successful load daily; dashboard edits use the tag", () => {
        expect(PUBLIC_DATASET_CACHE_LIFE.revalidate).toBe(86_400);
        expect(PUBLIC_DATASET_CACHE_LIFE.expire).toBeGreaterThan(
            PUBLIC_DATASET_CACHE_LIFE.revalidate,
        );
        // stale stays at 300 so the entry remains in the App Shell.
        expect(PUBLIC_DATASET_CACHE_LIFE.stale).toBe(300);
    });

    it("retries a failed load after at least 15 minutes, never 30 seconds", () => {
        expect(PUBLIC_DATASET_RETRY_CACHE_LIFE.revalidate).toBeGreaterThanOrEqual(900);
        expect(PUBLIC_DATASET_RETRY_CACHE_LIFE.expire).toBeGreaterThan(
            PUBLIC_DATASET_RETRY_CACHE_LIFE.revalidate,
        );
        expect(PUBLIC_DATASET_RETRY_CACHE_LIFE.stale).toBe(300);
    });
});

describe("createInFlightDeduper", () => {
    it("shares one load across concurrent callers", async () => {
        let release!: (value: string) => void;
        const load = vi.fn(() => new Promise<string>((resolve) => (release = resolve)));
        const deduped = createInFlightDeduper(load);
        const first = deduped();
        const second = deduped();
        expect(load).toHaveBeenCalledTimes(1);
        release("rows");
        await expect(first).resolves.toBe("rows");
        await expect(second).resolves.toBe("rows");
    });

    it("loads fresh after the previous load settles", async () => {
        const load = vi.fn(async () => "rows");
        const deduped = createInFlightDeduper(load);
        await deduped();
        await deduped();
        expect(load).toHaveBeenCalledTimes(2);
    });

    it("clears the slot after a rejection so a retry can load", async () => {
        const load = vi
            .fn<() => Promise<string>>()
            .mockRejectedValueOnce(new Error("neon down"))
            .mockResolvedValueOnce("rows");
        const deduped = createInFlightDeduper(load);
        await expect(deduped()).rejects.toThrow("neon down");
        await expect(deduped()).resolves.toBe("rows");
        expect(load).toHaveBeenCalledTimes(2);
    });
});
