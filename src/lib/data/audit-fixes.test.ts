import { beforeAll, describe, expect, it, vi } from "vitest";
import {
    classifyCompetition,
    cleanTeamName,
    parseClubCardName,
} from "./adapter";
import { scoreQuery } from "./query";
import type { Competition, Governorate } from "@/types";

// Regression tests for the 2026-12-18 05:00 audit fixes: polluted names,
// indistinguishable duplicates, misclassified/empty competitions, the
// duplicated WBLA tables, and irrelevant search results.

describe("polluted name cleaning", () => {
    it("strips a match date glued to a team name, keeps date-named clubs", () => {
        expect(cleanTeamName("العبور 5 ديسمبر 2026")).toBe("العبور");
        expect(cleanTeamName("نادي دمياط 25 سبتمبر 2026")).toBe("نادي دمياط");
        expect(cleanTeamName("بريف هارتس (Bravehearts) 13 ديسمبر")).toBe(
            "بريف هارتس (Bravehearts)",
        );
        expect(cleanTeamName("6 أكتوبر")).toBe("6 أكتوبر");
        expect(cleanTeamName("15 مايو (ب)")).toBe("15 مايو (ب)");
        expect(cleanTeamName("الاتحاد السكندري")).toBe("الاتحاد السكندري");
    });

    it("splits flattened club-card labels into name, region and team count", () => {
        expect(parseClubCardName("الزمالك الجيزة 9 فريق")).toEqual({
            name: "الزمالك",
            regionLabel: "الجيزة",
            declaredTeamCount: 9,
        });
        expect(parseClubCardName("جزيرة الورد الدقهلية ودمياط 9 فريق")).toEqual({
            name: "جزيرة الورد",
            regionLabel: "الدقهلية ودمياط",
            declaredTeamCount: 9,
        });
        expect(parseClubCardName("15 مايو القاهرة 3 فريق").name).toBe("15 مايو");
        // "غير محدد" is not a place.
        expect(parseClubCardName("الجونة غير محدد 0 فريق")).toEqual({
            name: "الجونة",
            regionLabel: null,
            declaredTeamCount: 0,
        });
        // No suffix / unknown tail: never guessed.
        expect(parseClubCardName("وادي دجلة")).toEqual({
            name: "وادي دجلة",
            regionLabel: null,
            declaredTeamCount: null,
        });
        expect(parseClubCardName("فريق الأحلام 3 فريق").name).toBe("فريق الأحلام 3 فريق");
    });
});

describe("competition classification from the name", () => {
    const governorates: Governorate[] = [
        { id: "gov-cairo", slug: "gov-cairo", name: "القاهرة" },
        { id: "gov-alex", slug: "gov-alex", name: "الإسكندرية" },
    ];
    const base: Competition = {
        id: "comp-x",
        slug: "x",
        name: "",
        nameEn: null,
        gender: "male",
        scope: "national",
        ageGroup: null,
        governorateId: null,
        logoUrl: null,
        description: null,
    };

    it("files شابات as female and zone competitions as regional", () => {
        const shabat = classifyCompetition(
            { ...base, name: "منطقة القاهرة شابات تحت 20 سنة" },
            governorates,
        );
        expect(shabat.gender).toBe("female");
        expect(shabat.scope).toBe("regional");
        expect(shabat.governorateId).toBe("gov-cairo");

        const alex = classifyCompetition({ ...base, name: "الإسكندرية: تحت 14 سنة" }, governorates);
        expect(alex.scope).toBe("regional");
        expect(alex.governorateId).toBe("gov-alex");

        const cairoSenior = classifyCompetition(
            { ...base, name: "منطقة القاهرة الممتاز رجال" },
            governorates,
        );
        expect(cairoSenior).toMatchObject({ gender: "male", scope: "regional" });
    });

    it("files Africa 3x3 cups as international and leaves national cups alone", () => {
        const africa = classifyCompetition(
            { ...base, name: "كأس إفريقيا لكرة السلة 3×3 2026 — سيدات البطولات الدولية" },
            governorates,
        );
        expect(africa).toMatchObject({ gender: "female", scope: "international" });

        const cup = classifyCompetition({ ...base, name: "كأس مصر ناشئين تحت 14 سنة" }, governorates);
        expect(cup).toMatchObject({ gender: "male", scope: "national", governorateId: null });
    });
});

describe("search relevance scoring", () => {
    const field = (text: string, weight = 3) => [{ text, weight }];

    it("ranks exact > prefix > word prefix > substring", () => {
        const exact = scoreQuery("الأهلي", field("الأهلي"))!;
        const prefix = scoreQuery("الأهلي", field("الأهلي المصري"))!;
        const wordPrefix = scoreQuery("الأهلي", field("البنك الأهلي"))!;
        const substring = scoreQuery("هلي", field("الأهلي"))!;
        expect(exact).toBeGreaterThan(prefix);
        expect(prefix).toBeGreaterThan(wordPrefix);
        expect(wordPrefix).toBeGreaterThan(0);
        expect(substring).toBeGreaterThan(0);
        expect(scoreQuery("الزمالك", field("الأهلي"))).toBeNull();
    });

    it("matches multi-token queries across fields and weights fields", () => {
        const across = scoreQuery("الأهلي 16", [
            { text: "الأهلي", weight: 3 },
            { text: "منطقة القاهرة ناشئين تحت 16 سنة", weight: 1 },
        ]);
        expect(across).not.toBeNull();
        const nameHit = scoreQuery("الأهلي", [{ text: "الأهلي", weight: 3 }])!;
        const mentionHit = scoreQuery("الأهلي", [{ text: "الأهلي", weight: 1 }])!;
        expect(nameHit).toBeGreaterThan(mentionHit);
    });
});

// Integration over the real imported snapshot (clock fixed like imported.test).
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-12-18T10:00:00Z") };
});

type DataLayer = typeof import("@/lib/data");
let data: DataLayer;

beforeAll(async () => {
    vi.stubEnv("DATA_SOURCE", "imported");
    vi.resetModules();
    data = await import("@/lib/data");
});

describe("audit fixes on the imported snapshot", () => {
    it("shows no blank club cards and cleans club-card names", async () => {
        const page = await data.getClubs({}, { limit: 24 });
        expect(page.items.length).toBeGreaterThan(0);
        expect(page.items.every((club) => club.name.trim() !== "")).toBe(true);
        expect(page.items.every((club) => !/\d+\s*فريق$/.test(club.name))).toBe(true);

        const zamalek = await data.getClubs({ query: "الزمالك" }, { limit: 5 });
        expect(zamalek.items[0].name).toBe("الزمالك");
        expect(zamalek.items[0].regionLabel).toBe("الجيزة");
    });

    it("hides empty competitions (incl. the phantom Egy Basketball) from lists", async () => {
        const competitions = await data.getCompetitions();
        expect(competitions.some((item) => item.name === "Egy Basketball")).toBe(false);
        expect(competitions.length).toBe(158 - 17);
        const search = await data.searchAll("Egy Basketball", 5);
        expect(search.competitions).toEqual([]);
    });

    it("classifies شابات/zone/Africa competitions correctly in the data", async () => {
        const competitions = await data.getCompetitions();
        const shabat = competitions.filter((item) => item.name.includes("شابات"));
        expect(shabat.length).toBeGreaterThan(0);
        expect(shabat.every((item) => item.gender === "female")).toBe(true);

        const alex = competitions.find((item) => item.name === "الإسكندرية: تحت 14 سنة");
        expect(alex).toMatchObject({ scope: "regional" });
        expect(alex?.governorate?.name).toBe("الإسكندرية");

        const africa = competitions.filter((item) => item.name.includes("3×3"));
        expect(africa.length).toBe(2);
        expect(africa.every((item) => item.scope === "international")).toBe(true);
    });

    it("shows one WBLA group stage with correct played counts", async () => {
        const details = await data.getCompetitionDetails("wbla-2026");
        expect(details).not.toBeNull();
        const groupStages = details!.stages.filter((stage) =>
            stage.groups.some((group) => ["المجموعة A", "المجموعة B", "المجموعة C"].includes(group.name)),
        );
        expect(groupStages).toHaveLength(1);
        expect(details!.stages.some((stage) => stage.id === "stage-st-239")).toBe(false);

        const groupB = groupStages[0].groups.find((group) => group.name === "المجموعة B")!;
        const standings = await data.getStandings(groupB.id);
        // Published table: every group-B team played 3 (not 5 with duplicates).
        expect(standings.every((row) => row.played === 3)).toBe(true);

        // KPA x MFM was filed under group A; the 2026-12-23 merge added
        // the same fixture in its real knockout stage, so the misplaced
        // copy is dropped as a duplicate and no unlinked group remains.
        const unlinked = details!.stages.flatMap((stage) => stage.groups)
            .find((group) => group.name.includes("غير مربوطة"));
        expect(unlinked).toBeUndefined();
        const knockout = details!.stages.flatMap((stage) => stage.groups)
            .find((group) => group.id === "group-st-277-main")!;
        const matches = await data.getMatches({ groupId: knockout.id }, { limit: 50 });
        const kpaMfm = matches.items.filter(
            (match) =>
                match.homeTeam.name.includes("KPA") && match.awayTeam.name.includes("MFM"),
        );
        expect(kpaMfm).toHaveLength(1);
    });

    it("gives دوري المرتبط a real standings table from its recorded matches", async () => {
        const details = await data.getCompetitionDetails("premier-men");
        const group = details!.stages[0].groups[0];
        expect(group.teams.length).toBeGreaterThan(0);
        const standings = await data.getStandings(group.id);
        expect(standings.some((row) => row.played > 0)).toBe(true);
    });

    it("ranks exact club/team names above passing mentions in search", async () => {
        const results = await data.searchAll("الزمالك", 5);
        expect(results.clubs[0]?.name).toBe("الزمالك");
        expect(results.teams[0]?.name).toBe("الزمالك");

        const polluted = await data.searchAll("العبور 5 ديسمبر", 5);
        expect(
            polluted.teams.every((team) => !/\d{4}$/.test(team.name)),
        ).toBe(true);
    });

    it("shows Al Ahly senior men once per competition, main competition first (batch 6)", async () => {
        // premier-men--t-al-ahly carried 6 participations in دوري المرتبط
        // رجال (one per stage) plus a U14 girls' finals entry that used to
        // sort first alphabetically and headline the team snapshot.
        const participations = await data.getTeamParticipations("premier-men--t-al-ahly");
        const competitionIds = participations.map((item) => item.competition.id);
        expect(new Set(competitionIds).size).toBe(competitionIds.length);
        expect(participations).toHaveLength(2);
        expect(participations[0].competition.name).toContain("دوري المرتبط رجال");
        expect(participations[0].competition.ageGroup).toBeNull();
        // The representative stage is the one with the real table (9 played).
        const standings = await data.getStandings(participations[0].group.id);
        const ahly = standings.find((row) => row.teamId === "premier-men--t-al-ahly");
        expect(ahly?.played).toBe(9);
        expect(ahly?.team.name).toBe("الأهلي");
    });

    it("venue counter equals the upcoming tab total on real data (batch 6)", async () => {
        const summary = await data.getVenueMatchSummary("client-venue-010");
        expect(summary.counts.total).toBeGreaterThan(0);
        expect(summary.counts.upcoming).toBe(summary.upcoming.length);
        expect(summary.counts.results).toBe(summary.results.length);
        expect(summary.counts.upcoming + summary.counts.results).toBeLessThanOrEqual(
            summary.counts.total,
        );
    });

    it("builds zones from regional competitions", async () => {
        const zones = await data.getZones();
        expect(zones.length).toBeGreaterThan(3);
        const cairo = zones.find((zone) => zone.governorate.name === "القاهرة");
        expect(cairo?.competitions.length).toBeGreaterThan(0);
        expect(
            cairo?.competitions.every((item) => item.scope === "regional"),
        ).toBe(true);
    });
});
