import { describe, expect, it } from "vitest";
import { competitionCategoryBanner } from "./competition-banner";

const senior = { ageGroup: null } as const;
const u16 = { ageGroup: { code: "u16", label: "تحت 16 سنة" } } as const;

describe("competition category banner", () => {
    it("maps each category in the delivered package to its banner", () => {
        expect(
            competitionCategoryBanner({
                name: "بطولة إفريقيا للأندية لكرة السلة سيدات 2026",
                gender: "female",
                scope: "international",
                ...senior,
            }),
        ).toBe("/images/other/africa-clubs-women-banner.png");
        expect(
            competitionCategoryBanner({
                name: "كأس السوبر المصري لكرة السلة",
                gender: "male",
                scope: "national",
                ...senior,
            }),
        ).toBe("/images/other/super-cup-men-banner.png");
        expect(
            competitionCategoryBanner({
                name: "الدوري الممتاز ب سيدات",
                gender: "female",
                scope: "national",
                ...senior,
            }),
        ).toBe("/images/other/premier-b-women-banner.png");
        expect(
            competitionCategoryBanner({
                name: "الدرجة الأولى رجال",
                gender: "male",
                scope: "national",
                ...senior,
            }),
        ).toBe("/images/other/first-division-men-banner.png");
        expect(
            competitionCategoryBanner({
                name: "دوري المرتبط - ناشئات تحت 16 سنة - دور الـ8",
                gender: "female",
                scope: "national",
                ...u16,
            }),
        ).toBe("/images/other/linked-league-girls-banner.png");
        expect(
            competitionCategoryBanner({
                name: "منطقة القاهرة ناشئين تحت 16 سنة",
                gender: "male",
                scope: "regional",
                ...u16,
            }),
        ).toBe("/images/other/regional-youth-boys-banner.png");
        expect(
            competitionCategoryBanner({
                name: "بطولة الإسكندرية الدرجة الأولى سيدات",
                gender: "female",
                scope: "regional",
                ...senior,
            }),
        ).toBe("/images/other/regional-senior-women-banner.png");
    });

    it("returns null when the package has no banner for the category", () => {
        // Senior linked league, youth cup editions and mixed festivals.
        expect(
            competitionCategoryBanner({
                name: "دوري المرتبط رجال",
                gender: "male",
                scope: "national",
                ...senior,
            }),
        ).toBeNull();
        expect(
            competitionCategoryBanner({
                name: "كأس مصر ناشئات تحت 14 سنة",
                gender: "female",
                scope: "national",
                ageGroup: { code: "u14", label: "تحت 14 سنة" },
            }),
        ).toBeNull();
        expect(
            competitionCategoryBanner({
                name: "مهرجان تحت 8 و9 سنة أولاد وبنات - منطقة القاهرة",
                gender: "female",
                scope: "regional",
                ageGroup: { code: "u8", label: "تحت 8 سنة" },
            }),
        ).toBeNull();
    });
});
