import { describe, expect, it } from "vitest";
import type { AdminDataset } from "./types";
import {
    competitionsByAgeGroup,
    competitionsByRegion,
    matchesByMonth,
    registrationsByAgeBand,
    teamsByClubLink,
    topClubsByTeamCount,
} from "./charts";
import { demoRegistrationsState } from "./registrations";

function dataset(partial: Partial<AdminDataset>): AdminDataset {
    return {
        governorates: [{ id: "gov-1", slug: "cairo", name: "القاهرة" }],
        competitions: [],
        seasons: [],
        stages: [],
        groups: [],
        participations: [],
        clubs: [],
        teams: [],
        venues: [],
        matches: [],
        newsCategories: [],
        news: [],
        ...partial,
    } as AdminDataset;
}

const match = (startsAt: string, status: string) =>
    ({ startsAt, status }) as AdminDataset["matches"][number];
const competition = (over: Record<string, unknown>) =>
    ({
        id: Math.random().toString(),
        slug: "x",
        name: "بطولة",
        nameEn: null,
        gender: "male",
        scope: "regional",
        ageGroup: null,
        governorateId: "gov-1",
        logoUrl: null,
        description: null,
        ...over,
    }) as AdminDataset["competitions"][number];
const club = (id: string, name: string) =>
    ({ id, name, regionLabel: null }) as AdminDataset["clubs"][number];
const team = (clubId: string | null) =>
    ({ clubId }) as AdminDataset["teams"][number];

describe("dashboard chart aggregations", () => {
    it("buckets matches by month and status, in date order", () => {
        const points = matchesByMonth(
            dataset({
                matches: [
                    match("2026-11-05T00:00:00+02:00", "finished"),
                    match("2026-10-01T00:00:00+02:00", "scheduled"),
                    match("2026-11-20T00:00:00+02:00", "forfeit"),
                    match("not-a-date", "finished"),
                ],
            }),
        );
        expect(points).toEqual([
            { month: "2026-10", total: 1, finished: 0, scheduled: 1, other: 0 },
            { month: "2026-11", total: 2, finished: 1, scheduled: 0, other: 1 },
        ]);
    });

    it("counts competitions by region and age group from the records", () => {
        const data = dataset({
            competitions: [
                competition({}),
                competition({ ageGroup: { code: "u16", label: "تحت 16 سنة" } }),
                competition({ governorateId: null, scope: "national" }),
                competition({ governorateId: null, scope: "international" }),
            ],
        });
        expect(competitionsByRegion(data)).toContainEqual({
            label: "القاهرة",
            count: 2,
        });
        expect(competitionsByRegion(data)).toContainEqual({
            label: "قومي",
            count: 1,
        });
        expect(competitionsByAgeGroup(data)).toContainEqual({
            label: "تحت 16 سنة",
            count: 1,
        });
        expect(competitionsByAgeGroup(data)).toContainEqual({
            label: "كبار (رجال/سيدات)",
            count: 3,
        });
    });

    it("splits linked vs unlinked teams and ranks clubs by team count", () => {
        const data = dataset({
            clubs: [club("c1", "الأهلي"), club("c2", "الزمالك")],
            teams: [team("c1"), team("c1"), team("c2"), team(null)],
        });
        expect(teamsByClubLink(data)).toEqual([
            { label: "فرق مربوطة بنادي", count: 3 },
            { label: "فرق لسه من غير نادي", count: 1 },
        ]);
        expect(topClubsByTeamCount(data)[0]).toEqual({
            label: "الأهلي",
            count: 2,
        });
    });

    it("returns empty series for empty data instead of inventing numbers", () => {
        const data = dataset({});
        expect(matchesByMonth(data)).toEqual([]);
        expect(competitionsByRegion(data)).toEqual([]);
        expect(topClubsByTeamCount(data)).toEqual([]);
    });

    it("buckets academy registrations by age band", () => {
        const { academy } = demoRegistrationsState();
        const points = registrationsByAgeBand(academy);
        expect(points.reduce((sum, p) => sum + p.count, 0)).toBe(academy.length);
        expect(points).toContainEqual({ label: "13-17", count: 2 });
    });
});
