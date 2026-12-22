import { describe, expect, it } from "vitest";
import type { ClubView, TeamView } from "@/types";
import { clubDisplayKey, dedupeClubs, dedupeTeams, teamDisplayKey } from "./dedupe";

// Display de-duplication must collapse only indistinguishable cards and
// never guess that two distinguishable records are the same club/team.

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

    it("keeps same-named clubs that differ by place or branch name", () => {
        const records = [
            club({ id: "october-blank", name: "6 أكتوبر" }),
            club({ id: "october-giza", name: "6 أكتوبر", regionLabel: "الجيزة" }),
            club({ id: "ahly-zayed", nameEn: "Al Ahly (Sheikh Zayed Branch)" }),
            club({ id: "ahly-nasr", nameEn: "Al Ahly (Nasr City Branch)" }),
        ];
        expect(dedupeClubs(records)).toHaveLength(4);
    });

    it("treats Arabic spelling variants of the same display name as one card", () => {
        const records = [
            club({ id: "a", name: "الاهلي", regionLabel: "القاهرة" }),
            club({ id: "b", name: "الأهلي", regionLabel: "القاهرة" }),
        ];
        expect(clubDisplayKey(records[0])).toBe(clubDisplayKey(records[1]));
        expect(dedupeClubs(records)).toHaveLength(1);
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

    it("keeps same-named squads from different competitions or squads", () => {
        const records = [
            team({ id: "senior", contextLabel: "دوري السوبر رجال" }),
            team({ id: "u16", contextLabel: "منطقة القاهرة ناشئين تحت 16 سنة" }),
            team({ id: "b-squad", contextLabel: "دوري السوبر رجال", squadLabel: "ب" }),
        ];
        expect(dedupeTeams(records)).toHaveLength(3);
    });
});
