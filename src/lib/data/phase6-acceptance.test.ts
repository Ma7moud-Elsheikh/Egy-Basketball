import { describe, expect, it, vi } from "vitest";
import mockClubs from "@/data/mock/clubs.json";
import mockCoaches from "@/data/mock/coaches.json";
import mockCompetitions from "@/data/mock/competitions.json";
import mockGovernorates from "@/data/mock/governorates.json";
import mockGroups from "@/data/mock/groups.json";
import mockMatches from "@/data/mock/matches.json";
import mockNews from "@/data/mock/news.json";
import mockNewsCategories from "@/data/mock/news-categories.json";
import mockParticipations from "@/data/mock/participations.json";
import mockPeople from "@/data/mock/people.json";
import mockRoster from "@/data/mock/roster.json";
import mockSeasons from "@/data/mock/seasons.json";
import mockStages from "@/data/mock/stages.json";
import mockTeams from "@/data/mock/teams.json";
import mockVenues from "@/data/mock/venues.json";
import { searchStatsPages } from "@/lib/stats-search";
import type { StatsPage } from "@/lib/stats-pages";
import { adaptMockData, type MockRaw } from "./adapter";
import { includesQuery, scoreQuery } from "./query";
import { buildStore } from "./store";

// Phase 6 local acceptance (pre-publish): simulate one dashboard round
// that adds every entity type, as the database dataset would arrive,
// and prove each addition resolves in its section data, section/global
// search matching, and its direct-page view builder. The live round
// after Mahmoud publishes still has to repeat this against Neon.

vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2027-01-01T12:00:00Z") };
});

const MARKER = "60606";
const clone = <T>(value: T): T => structuredClone(value);

function datasetWithAdditions() {
    const raw = clone({
        governorates: mockGovernorates,
        venues: mockVenues,
        competitions: mockCompetitions,
        seasons: mockSeasons,
        stages: mockStages,
        groups: mockGroups,
        clubs: mockClubs,
        teams: mockTeams,
        participations: mockParticipations,
        people: mockPeople,
        roster: mockRoster,
        coachAssignments: mockCoaches,
        newsCategories: mockNewsCategories,
        matchFixtures: mockMatches,
        newsFixtures: mockNews,
    }) as unknown as MockRaw;

    raw.clubs.push(
        { ...clone(raw.clubs[0]), id: "phase6-club-1", slug: "phase6-club-1", name: `اختبار ${MARKER} نادي أول` },
        { ...clone(raw.clubs[0]), id: "phase6-club-2", slug: "phase6-club-2", name: `اختبار ${MARKER} نادي ثان` },
    );
    raw.teams.push(
        { ...clone(raw.teams[0]), id: "phase6-team-1", slug: "phase6-team-1", name: `اختبار ${MARKER} فريق أول`, clubId: "phase6-club-1" },
        { ...clone(raw.teams[0]), id: "phase6-team-2", slug: "phase6-team-2", name: `اختبار ${MARKER} فريق ثان`, clubId: "phase6-club-2" },
    );
    raw.competitions.push({
        ...clone(raw.competitions[0]),
        id: "phase6-comp",
        slug: "phase6-comp",
        name: `اختبار ${MARKER} بطولة`,
    });
    raw.seasons.push({
        ...clone(raw.seasons[0]),
        id: "phase6-season",
        competitionId: "phase6-comp",
        label: `2027/2028 ${MARKER}`,
        isCurrent: true,
    });
    raw.stages.push({
        ...clone(raw.stages[0]),
        id: "phase6-stage",
        seasonId: "phase6-season",
        name: `اختبار ${MARKER} مرحلة`,
        linkedStageId: null,
    });
    raw.groups.push({
        ...clone(raw.groups[0]),
        id: "phase6-group",
        stageId: "phase6-stage",
        name: `اختبار ${MARKER} مجموعة`,
    });
    raw.participations.push(
        { id: "phase6-part-1", groupId: "phase6-group", teamId: "phase6-team-1" },
        { id: "phase6-part-2", groupId: "phase6-group", teamId: "phase6-team-2" },
    );
    raw.matchFixtures.push({
        ...clone(raw.matchFixtures[0]),
        id: "phase6-match",
        groupId: "phase6-group",
        homeTeamId: "phase6-team-1",
        awayTeamId: "phase6-team-2",
        dayOffset: 1,
        time: "20:00",
        status: "scheduled",
        homeScore: null,
        awayScore: null,
        quarterScores: null,
    });
    raw.newsCategories.push({
        id: "phase6-cat",
        slug: "phase6-cat",
        name: `اختبار ${MARKER} تصنيف`,
    });
    raw.newsFixtures.push({
        ...clone(raw.newsFixtures[0]),
        id: "phase6-news",
        slug: "phase6-news",
        title: `اختبار ${MARKER} خبر`,
        categoryId: "phase6-cat",
        competitionId: "phase6-comp",
        clubId: "phase6-club-1",
        teamId: "phase6-team-1",
        publishedDayOffset: 0,
        publishedTime: "10:00",
    });
    return adaptMockData(raw);
}

describe("phase 6 local acceptance: one dashboard round, every type", () => {
    it("resolves every addition in section data, search matching and direct views", async () => {
        const store = buildStore(datasetWithAdditions(), "database");

        // Section lists + counts.
        expect(store.clubs.filter((c) => c.id.startsWith("phase6-"))).toHaveLength(2);
        expect(store.teams.filter((t) => t.id.startsWith("phase6-"))).toHaveLength(2);
        expect(store.competitionIdsWithContent.has("phase6-comp")).toBe(true);
        expect(store.dashboardCompetitionIds.has("phase6-comp")).toBe(true);
        expect(store.availability().counts.clubs).toBe(mockClubs.length + 2);
        expect(store.availability().counts.teams).toBe(mockTeams.length + 2);
        expect(store.availability().counts.competitions).toBe(mockCompetitions.length + 1);

        // Direct-page view builders (slug/id lookup + joins).
        const club = store.clubs.find((c) => c.slug === "phase6-club-1");
        expect(club && store.buildClubView(club).teams.map((t) => t.id)).toEqual([
            "phase6-team-1",
        ]);
        const team = store.teams.find((t) => t.slug === "phase6-team-1");
        expect(team && store.buildTeamView(team).club?.id).toBe("phase6-club-1");
        const competition = store.competitions.find((c) => c.slug === "phase6-comp");
        expect(competition && store.buildCompetitionView(competition).seasonLabel).toContain(
            MARKER,
        );
        const context = store.groupContextById.get("phase6-group");
        expect(context?.competition.id).toBe("phase6-comp");
        expect(context?.season.id).toBe("phase6-season");
        expect(context?.stage.id).toBe("phase6-stage");
        expect(
            (store.participationsByGroupId.get("phase6-group") ?? []).map((p) => p.teamId),
        ).toEqual(["phase6-team-1", "phase6-team-2"]);

        const match = (await store.loadMatches()).find((m) => m.id === "phase6-match");
        expect(match).toBeDefined();
        const matchView = store.buildMatchView(match!);
        expect(matchView.homeTeam.id).toBe("phase6-team-1");
        expect(matchView.awayTeam.id).toBe("phase6-team-2");
        expect(matchView.competition.id).toBe("phase6-comp");

        const article = (await store.loadNews()).find((n) => n.id === "phase6-news");
        expect(article).toBeDefined();
        const newsView = store.buildNewsView(article!);
        expect(newsView.category.id).toBe("phase6-cat");
        expect(newsView.club?.id).toBe("phase6-club-1");
        expect(newsView.team?.id).toBe("phase6-team-1");
        expect(newsView.competition?.id).toBe("phase6-comp");

        // Section + global search matching share this matcher.
        for (const name of [
            club!.name,
            team!.name,
            competition!.name,
            article!.title,
            matchView.homeTeam.name,
        ]) {
            expect(includesQuery(MARKER, name)).toBe(true);
            expect(scoreQuery(MARKER, [{ text: name, weight: 1 }])).toBeGreaterThan(0);
        }
    });

    it("shows a brand-new empty dashboard competition in lists and search", () => {
        const dataset = datasetWithAdditions();
        dataset.participations = dataset.participations.filter(
            (p) => !p.id.startsWith("phase6-"),
        );
        dataset.matchFixtures = dataset.matchFixtures.filter(
            (m) => m.id !== "phase6-match",
        );
        const store = buildStore(dataset, "database");
        expect(store.competitionIdsWithContent.has("phase6-comp")).toBe(true);
        expect(store.dashboardCompetitionIds.has("phase6-comp")).toBe(true);
        // Not in the sitemap set until it has content.
        expect(store.sitemapCompetitionIds.has("phase6-comp")).toBe(false);
    });

    it("finds a published stats page and its player by the marker", () => {
        const page = {
            id: "phase6-stats",
            slug: "phase6-stats",
            title: `اختبار ${MARKER} إحصائيات`,
            published: true,
            teams: [
                {
                    id: "phase6-stats-team",
                    name: `اختبار ${MARKER} فريق إحصائيات`,
                    players: [
                        {
                            id: "phase6-player",
                            name: `اختبار ${MARKER} لاعب`,
                            number: 6,
                            games: 6,
                            points: 60,
                            rebounds: 30,
                            assists: 12,
                            steals: 6,
                            blocks: 3,
                            turnovers: 6,
                            fouls: 6,
                            minutes: 120,
                            fgMade: 20,
                            fgAttempted: 40,
                            threeMade: 5,
                            threeAttempted: 10,
                            ftMade: 15,
                            ftAttempted: 20,
                        },
                    ],
                },
            ],
        } as unknown as StatsPage;
        const results = searchStatsPages([page], MARKER, 5);
        expect(results).toHaveLength(1);
        expect(results[0].slug).toBe("phase6-stats");
        expect(results[0].matchedLabel).toContain(MARKER);
        expect(results[0].matchedLabel).toContain("لاعب");
    });
});
