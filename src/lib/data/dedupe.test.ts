import { describe, expect, it } from "vitest";
import type { ClubView, TeamView } from "@/types";
import { clubDisplayKey, dedupeClubs, dedupeTeams, teamDisplayKey } from "./dedupe";

// Display de-duplication collapses same-name club cards (2026-12-23 order)
// without merging records in the data; team squads stay distinguished by
// competition context.

function club(overrides: Partial<ClubView>): ClubView {
    return {
        id: "club-x",
        slug: "club-x",
        name: "الأهلي",
        nameIsRecorded: true,
        regionLabel: null,
        declaredTeamCount: null,
        nameEn: null,
        governorateId: null,
        city: null,
        description: null,
        logoUrl: null,
        governorate: null,
        teams: [],
        ...overrides,
    };
}

function team(overrides: Partial<TeamView>): TeamView {
    return {
        id: "team-x",
        slug: "team-x",
        name: "الأهلي",
        nameEn: null,
        shortName: null,
        clubId: null,
        country: null,
        squadLabel: null,
        logoUrl: null,
        club: null,
        contextLabel: null,
        ...overrides,
    };
}

describe("club display de-duplication", () => {
    it("collapses indistinguishable records, keeping the one with most teams", () => {
        const empty = club({ id: "a", slug: "a" });
        const rich = club({
            id: "b",
            slug: "b",
            teams: [team({}), team({ id: "t2" })],
        });
        expect(dedupeClubs([empty, rich]).map((item) => item.id)).toEqual(["b"]);
    });

    it("shows same-named clubs once, keeping the record with most teams", () => {
        const records = [
            club({ id: "october-blank", name: "6 أكتوبر" }),
            club({
                id: "october-giza",
                name: "6 أكتوبر",
                regionLabel: "الجيزة",
                teams: [team({})],
            }),
            club({ id: "ahly-empty", name: "الأهلي" }),
            club({
                id: "ahly-rich",
                name: "الأهلي",
                regionLabel: "القاهرة",
                teams: [team({}), team({ id: "t2" })],
            }),
        ];
        expect(dedupeClubs(records).map((item) => item.id)).toEqual([
            "october-giza",
            "ahly-rich",
        ]);
    });

    it("treats Arabic spelling variants of the same display name as one card", () => {
        const records = [
            club({ id: "a", name: "الاهلي", regionLabel: "القاهرة" }),
            club({ id: "b", name: "الأهلي", regionLabel: "القاهرة" }),
        ];
        expect(clubDisplayKey(records[0])).toBe(clubDisplayKey(records[1]));
        expect(dedupeClubs(records)).toHaveLength(1);
    });

    it("keeps same-named clubs in different known regions as separate cards", () => {
        const records = [
            club({ id: "a", name: "السلام", regionLabel: "القاهرة" }),
            club({ id: "b", name: "السلام", regionLabel: "الإسكندرية" }),
        ];
        expect(dedupeClubs(records)).toHaveLength(2);
    });

    it("treats a leading نادي/النادي and punctuation as the same club", () => {
        const records = [
            club({ id: "a", name: "نادي الصيد" }),
            club({ id: "b", name: "الصيد", teams: [team({})] }),
            club({ id: "c", name: "نادي دسوق" }),
            club({ id: "d", name: "دسوق" }),
        ];
        expect(dedupeClubs(records).map((item) => item.id)).toEqual(["b", "c"]);
    });
});

describe("team display de-duplication", () => {
    it("collapses the same squad in the same headline competition", () => {
        const records = [
            team({ id: "a", contextLabel: "دوري السوبر رجال" }),
            team({ id: "b", contextLabel: "دوري السوبر رجال (+3 بطولة أخرى)" }),
        ];
        expect(teamDisplayKey(records[0])).toBe(teamDisplayKey(records[1]));
        expect(dedupeTeams(records).map((item) => item.id)).toEqual(["a"]);
    });

    it("collapses the same squad whether or not it is linked to its club", () => {
        const records = [
            team({ id: "unlinked", contextLabel: "الدوري الممتاز سيدات" }),
            team({
                id: "linked",
                contextLabel: "الدوري الممتاز سيدات (+1 بطولة أخرى)",
                club: club({ name: "الاهلي" }),
            }),
        ];
        expect(dedupeTeams(records).map((item) => item.id)).toEqual(["unlinked"]);
    });

    it("keeps same-named squads from different competitions or squads", () => {
        const records = [
            team({ id: "senior", contextLabel: "دوري السوبر رجال" }),
            team({ id: "u16", contextLabel: "منطقة القاهرة ناشئين تحت 16 سنة" }),
            team({ id: "b-squad", contextLabel: "دوري السوبر رجال", squadLabel: "ب" }),
        ];
        expect(dedupeTeams(records)).toHaveLength(3);
    });
});
