import { describe, expect, it } from "vitest";
import {
    adaptImportedData,
    cleanCompetitionName,
    cleanStageName,
    withUniqueTeamSlugs,
    type ImportedRaw,
} from "./adapter";
import { resolveDataSource } from "./source";

describe("data source switch", () => {
    it("defaults to the imported real data", () => {
        expect(resolveDataSource(undefined)).toBe("imported");
        expect(resolveDataSource("")).toBe("imported");
        expect(resolveDataSource("imported")).toBe("imported");
        expect(resolveDataSource("mock")).toBe("mock");
    });

    it("rejects an unknown source instead of silently mixing datasets", () => {
        expect(() => resolveDataSource("staging")).toThrow(/Unknown DATA_SOURCE/);
    });
});

describe("imported adapter presentation fixes", () => {
    it("trims SEO wording from competition names", () => {
        expect(cleanCompetitionName("دوري المرتبط رجال 2026/2027 — النتائج والترتيب")).toBe(
            "دوري المرتبط رجال 2026/2027",
        );
        expect(
            cleanCompetitionName("ترتيب مجموعات بطولة إفريقيا للأندية لكرة السلة سيدات 2026"),
        ).toBe("بطولة إفريقيا للأندية لكرة السلة سيدات 2026");
        expect(cleanCompetitionName("الدرجة الأولى رجال")).toBe("الدرجة الأولى رجال");
        // Article titles glued onto competition names (2026-12-22 review):
        // the filter/list shows the competition, not the article title.
        expect(cleanCompetitionName("نتائج وترتيب بطولة القاهرة ناشئين تحت 16 سنة")).toBe(
            "بطولة القاهرة ناشئين تحت 16 سنة",
        );
        expect(
            cleanCompetitionName(
                "جدول ترتيب نهائيات منطقة القاهرة لكرة السلة تحت 14 سنة 2026 والنتائج الكاملة",
            ),
        ).toBe("نهائيات منطقة القاهرة لكرة السلة تحت 14 سنة 2026");
        expect(cleanStageName("بعد اللقطة")).toBe("مباريات لاحقة");
        expect(cleanStageName("الدور الأول")).toBe("الدور الأول");
    });

    it("makes repeated team slugs unique by falling back to the team id", () => {
        const team = (id: string, slug: string) => ({
            id,
            slug,
            name: id,
            nameEn: null,
            shortName: null,
            clubId: null,
            country: null,
            squadLabel: null,
            logoUrl: null,
        });
        const teams = withUniqueTeamSlugs([
            team("comp-a--t-ahly", "t-ahly"),
            team("comp-b--t-ahly", "t-ahly"),
            team("team-unique", "t-unique"),
        ]);
        expect(teams.map((item) => item.slug)).toEqual([
            "comp-a--t-ahly",
            "comp-b--t-ahly",
            "t-unique",
        ]);
    });

    it("keeps people/venues empty, flags date-only matches and provisional tables", () => {
        const raw = {
            governorates: [],
            competitions: [],
            seasons: [],
            stages: [],
            groups: [
                {
                    id: "group-1",
                    stageId: "stage-1",
                    name: "المجموعة الأولى",
                    order: 1,
                    zones: [],
                    isProvisional: false,
                    notes: ["لا يوجد جدول ترتيب منشور على صفحة المرحلة وقت الاستخراج."],
                    sourcePath: "/p/st-1.html",
                },
            ],
            clubs: [],
            teams: [],
            participations: [],
            matches: [
                {
                    id: "match-1",
                    groupId: "group-1",
                    round: null,
                    homeTeamId: "team-1",
                    awayTeamId: "team-2",
                    venueId: null,
                    venueName: "صالة تجريبية",
                    startsAt: "2026-12-15T00:00:00+02:00",
                    status: "finished",
                    statusNote: null,
                    homeScore: 80,
                    awayScore: 70,
                    quarterScores: null,
                    period: null,
                    postponedTo: null,
                    forfeitedByTeamId: null,
                    sourceName: "Egy Basketball",
                    sourceUrl: "https://egybasketball.com/p/m-1.html",
                    updatedAt: "2026-12-15T00:00:00+02:00",
                },
            ],
            newsCategories: [],
            news: [],
            // The published table covers 10 played matches per team; only one
            // detailed result was extracted, so the computed table is partial.
            publishedStandings: [
                {
                    groupId: "group-1",
                    rows: [{ played: 10 }, { played: 10 }],
                },
            ],
        } as unknown as ImportedRaw;

        const dataset = adaptImportedData(raw);
        expect(dataset.venues).toEqual([]);
        expect(dataset.people).toEqual([]);
        expect(dataset.roster).toEqual([]);
        expect(dataset.coachAssignments).toEqual([]);
        expect(dataset.matches[0]).toMatchObject({
            venueName: "صالة تجريبية",
            startsAtIsDateOnly: true,
        });
        expect(dataset.groups[0].isProvisional).toBe(true);
        expect(dataset.groups[0].notes.join(" ")).not.toContain("وقت الاستخراج");
        expect(dataset.groups[0].notes.join(" ")).toContain("جدول مؤقت");
    });
});
