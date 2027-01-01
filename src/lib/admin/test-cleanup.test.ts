import { describe, expect, it } from "vitest";
import {
    scanTestCleanupCandidates,
    strongTestMarker,
} from "./test-cleanup";
import type { AdminDataset } from "./types";

function dataset(partial: Partial<Record<keyof AdminDataset, unknown[]>>): AdminDataset {
    return {
        governorates: [],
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

describe("strongTestMarker", () => {
    it("matches the known QA run markers", () => {
        expect(strongTestMarker("اختبار نادي QA0101X7")).toBeTruthy();
        expect(strongTestMarker("qa-test-club-0101x7")).toBeTruthy();
        expect(strongTestMarker("اختبار 7319 2027-01-01 نادي زورق النجوم")).toBeTruthy();
        expect(strongTestMarker("test-7319-club-zawraq")).toBeTruthy();
        expect(strongTestMarker("اختبار 2027-01-01 4827 بطولة")).toBeTruthy();
        expect(strongTestMarker("muse-test-news-2026-12-30-a")).toBeTruthy();
        expect(strongTestMarker("اختبار حذف تسجيل")).toBeTruthy();
    });

    it("never matches a lone test word or a lone number", () => {
        expect(strongTestMarker("اختبار القدرات الرياضية")).toBeNull();
        expect(strongTestMarker("نادي 7319 الرياضي")).toBeNull();
        expect(strongTestMarker("بطولة 4827")).toBeNull();
        expect(strongTestMarker("الأهلي")).toBeNull();
        expect(strongTestMarker("testimonial match")).toBeNull();
    });
});

describe("scanTestCleanupCandidates", () => {
    it("lists marked entities with a preview reason", () => {
        const scan = scanTestCleanupCandidates(
            dataset({
                clubs: [
                    { id: "c1", name: "اختبار نادي QA0101X7", slug: "qa-test-club-0101x7" },
                    { id: "c2", name: "الأهلي", slug: "al-ahly" },
                ],
            }),
        );
        expect(scan.candidates).toHaveLength(1);
        expect(scan.candidates[0]).toMatchObject({ id: "c1", collection: "clubs" });
        expect(scan.candidates[0].reason).toContain("QA0101X7");
    });

    it("keeps a real match against a test team out of the sweep", () => {
        const scan = scanTestCleanupCandidates(
            dataset({
                teams: [
                    { id: "t-test", name: "اختبار فريق أ QA0101X7" },
                    { id: "t-test-2", name: "اختبار فريق ب QA0101X7" },
                    { id: "t-real", name: "الزمالك" },
                ],
                groups: [{ id: "g-test", name: "اختبار مجموعة QA0101X7" }],
                matches: [
                    { id: "m-real", homeTeamId: "t-test", awayTeamId: "t-real" },
                    { id: "m-test", homeTeamId: "t-test", awayTeamId: "t-test-2" },
                ],
                participations: [
                    { id: "p-test", teamId: "t-test", groupId: "g-test" },
                    { id: "p-real", teamId: "t-real", groupId: "g-test" },
                ],
            }),
        );
        const ids = scan.candidates.map((candidate) => candidate.id);
        expect(ids).toContain("m-test");
        expect(ids).toContain("p-test");
        expect(ids).not.toContain("m-real");
        expect(ids).not.toContain("p-real");
        expect(scan.excludedLinked).toBe(2);
    });

    it("lists a marked venue as a candidate", () => {
        const scan = scanTestCleanupCandidates(
            dataset({
                venues: [
                    { id: "v1", name: "اختبار ملعب QA0101X7", slug: "qa-test-venue-0101x7" },
                    { id: "v2", name: "صالة القاهرة", slug: "cairo-hall" },
                ],
            }),
        );
        expect(scan.candidates).toHaveLength(1);
        expect(scan.candidates[0]).toMatchObject({ id: "v1", collection: "venues" });
    });

    it("orders matches before the teams they reference", () => {
        const scan = scanTestCleanupCandidates(
            dataset({
                teams: [
                    { id: "t1", name: "اختبار 7319 فريق أول" },
                    { id: "t2", name: "اختبار 7319 فريق ثانٍ" },
                ],
                matches: [{ id: "m1", homeTeamId: "t1", awayTeamId: "t2" }],
            }),
        );
        expect(scan.candidates[0].collection).toBe("matches");
    });
});
