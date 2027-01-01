import { describe, expect, it, vi } from "vitest";
import { groupSeasonTeams } from "@/components/competitions/competition-utils";
import {
    isMoreMenuOpen,
    moreMenuClosed,
    moreMenuHoverEnter,
    moreMenuHoverLeave,
    moreMenuToggleClick,
    moreMenuTrapActive,
} from "@/components/layout/more-menu-state";
import {
    isInOrAboveViewport,
    revealDelaySeconds,
    REVEAL_MAX_DELAY_SECONDS,
    REVEAL_SAFETY_MS,
} from "@/components/motion/reveal-plan";
import { copyrightYearLabel, getCairoYear } from "@/lib/cairo-time";
import { getLatestNews, getNews } from "@/lib/data";
import { isExtractionNote } from "@/lib/data/adapter";
import { selectPublicNews, sortNewsNewestFirst } from "@/lib/data/news-list";
import { buildFilterHref } from "@/lib/filter-params";
import { competitionFilterOptions } from "@/lib/labels";
import type { StageView, Team } from "@/types";

// Same fixed clock as data.test.ts: November 2, 2026 at 12:00 in Cairo.
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

describe("public news ordering and scheduling", () => {
    const now = new Date("2026-11-02T10:00:00Z"); // 12:00 Cairo
    const articles = [
        { id: "old", publishedAt: "2026-10-30T09:00:00+02:00" },
        { id: "future", publishedAt: "2026-11-03T09:00:00+02:00" },
        { id: "today", publishedAt: "2026-11-02T09:00:00+02:00" },
        { id: "yesterday", publishedAt: "2026-11-01T09:00:00+02:00" },
    ];

    it("sorts newest first regardless of the adapter's order", () => {
        expect(sortNewsNewestFirst(articles).map((a) => a.id)).toEqual([
            "future",
            "today",
            "yesterday",
            "old",
        ]);
        // Input order is not mutated.
        expect(articles[0].id).toBe("old");
    });

    it("hides future-dated articles and puts today's newest in the top 3", () => {
        const visible = selectPublicNews(articles, now);
        expect(visible.map((a) => a.id)).toEqual(["today", "yesterday", "old"]);
        expect(visible.slice(0, 3)[0].id).toBe("today");
    });

    it("shows an article once its publish time arrives", () => {
        const later = new Date("2026-11-03T08:00:00Z"); // after 09:00 Cairo
        expect(selectPublicNews(articles, later)[0].id).toBe("future");
    });

    it("home latest and /news agree through the one reader", async () => {
        const latest = await getLatestNews(3);
        const page = await getNews({}, { limit: 9 });
        expect(latest.map((a) => a.id)).toEqual(page.items.slice(0, 3).map((a) => a.id));
        const times = page.items.map((a) => Date.parse(a.publishedAt));
        expect(times).toEqual([...times].sort((a, b) => b - a));
    });
});

describe("reveal plan", () => {
    it("never hides elements inside or above the viewport", () => {
        expect(isInOrAboveViewport({ top: 100, bottom: 300 }, 800)).toBe(true);
        expect(isInOrAboveViewport({ top: -400, bottom: -50 }, 800)).toBe(true);
        expect(isInOrAboveViewport({ top: 799, bottom: 900 }, 800)).toBe(true);
        expect(isInOrAboveViewport({ top: 800, bottom: 1000 }, 800)).toBe(false);
        expect(isInOrAboveViewport({ top: 1200, bottom: 1400 }, 800)).toBe(false);
    });

    it("caps the total stagger delay at ~0.3s", () => {
        for (let index = 0; index < 12; index++) {
            expect(revealDelaySeconds(index, 0, 0.08)).toBeLessThanOrEqual(
                REVEAL_MAX_DELAY_SECONDS,
            );
        }
        expect(revealDelaySeconds(11, 0, 0.08)).toBe(REVEAL_MAX_DELAY_SECONDS);
        expect(REVEAL_SAFETY_MS).toBe(1200);
    });
});

const team = (id: string, name: string): Team => ({ id, name, slug: id }) as unknown as Team;

describe("competition participating teams", () => {
    const stages = [
        {
            id: "stage-1",
            name: "دور المجموعات",
            order: 1,
            groups: [
                {
                    id: "g1",
                    name: "المجموعة الأولى",
                    teams: [team("t1", "الأهلي"), team("t2", "الزمالك")],
                },
                { id: "g2", name: "المجموعة الثانية", teams: [team("t3", "الأهلي")] },
            ],
        },
        {
            id: "stage-2",
            name: "الأدوار الإقصائية",
            order: 2,
            groups: [{ id: "g3", name: "نصف النهائي", teams: [team("t1", "الأهلي")] }],
        },
    ] as unknown as StageView[];

    it("groups under stage/group, dedupes by id, keeps same-named teams", () => {
        const { total, sections } = groupSeasonTeams(stages);
        // t1 appears in two stages but counts once; t3 shares t1's name
        // and still shows. The knockout section is left empty and dropped.
        expect(total).toBe(3);
        expect(sections).toHaveLength(1);
        expect(sections[0].groups.map((g) => g.entries.map((e) => e.team.id))).toEqual([
            ["t1", "t2"],
            ["t3"],
        ]);
        expect(sections[0].groups[1].entries[0].contextLabel).toBe(
            "دور المجموعات · المجموعة الثانية",
        );
    });
});

describe("extraction notes", () => {
    it("matches only the extractor's literal texts", () => {
        expect(isExtractionNote("لا يوجد جدول ترتيب منشور على صفحة المرحلة وقت الاستخراج.")).toBe(
            true,
        );
        expect(isExtractionNote("لا يوجد جدول ترتيب منشور على الصفحة وقت الاستخراج.")).toBe(true);
        expect(isExtractionNote("لا يوجد جدول ترتيب منشور على صفحة البطولة وقت الاستخراج.")).toBe(
            true,
        );
    });

    it("keeps an admin note that merely mentions the phrase", () => {
        expect(isExtractionNote("راجعنا الجدول وقت الاستخراج ووجدناه مكتملًا.")).toBe(false);
        expect(isExtractionNote("وقت الاستخراج")).toBe(false);
    });
});

describe("competition filter options", () => {
    it("keeps a dashboard competition sharing name and season with an imported one", () => {
        const options = competitionFilterOptions([
            {
                id: "imported-1",
                name: "بطولة القاهرة",
                seasonLabel: "2026/2027",
                gender: "male",
                scope: "regional",
                ageGroup: { code: "u18", label: "تحت 18 سنة" },
                governorate: { id: "gov-cairo", name: "القاهرة" },
            },
            {
                id: "dashboard-9",
                name: "بطولة القاهرة",
                seasonLabel: "2026/2027",
                gender: "female",
                scope: "regional",
                ageGroup: { code: "u18", label: "تحت 18 سنة" },
                governorate: { id: "gov-cairo", name: "القاهرة" },
            },
        ]);
        expect(options.map((o) => o.value)).toEqual(["imported-1", "dashboard-9"]);
        expect(options[0].label).not.toBe(options[1].label);
        expect(options[1].label).toContain("بنات");
    });

    it("still tells fully identical names apart", () => {
        const options = competitionFilterOptions([
            { id: "aaaaaaaaaa", name: "بطولة", seasonLabel: "2026/2027" },
            { id: "bbbbbbbbbb", name: "بطولة", seasonLabel: "2026/2027" },
        ]);
        expect(options).toHaveLength(2);
        expect(options[0].label).not.toBe(options[1].label);
    });
});

describe("filter href building", () => {
    it("preserves other parameters and resets the page", () => {
        expect(buildFilterHref("/teams", "?page=3&competition=c1&tab=x", [["q", "أهلي"]])).toBe(
            "/teams?competition=c1&tab=x&q=%D8%A3%D9%87%D9%84%D9%8A",
        );
    });

    it("removes cleared fields", () => {
        expect(buildFilterHref("/teams", "?q=old&competition=c1&page=2", [["q", ""]])).toBe(
            "/teams?competition=c1",
        );
        expect(buildFilterHref("/competitions", "?gender=male", [["gender", ""]])).toBe(
            "/competitions",
        );
    });
});

describe("more menu state", () => {
    it("first click pins a hover-open menu, second click closes it", () => {
        let state = moreMenuHoverEnter(moreMenuClosed, true);
        expect(isMoreMenuOpen(state)).toBe(true);
        state = moreMenuToggleClick(state);
        expect(state).toEqual({ hoverOpen: true, pinnedOpen: true });
        // Mouse-leave does not close a pinned menu.
        state = moreMenuHoverLeave(state);
        expect(isMoreMenuOpen(state)).toBe(true);
        state = moreMenuToggleClick(state);
        expect(isMoreMenuOpen(state)).toBe(false);
    });

    it("mouse-leave closes an unpinned hover menu", () => {
        const state = moreMenuHoverLeave(moreMenuHoverEnter(moreMenuClosed, true));
        expect(isMoreMenuOpen(state)).toBe(false);
    });

    it("touch/keyboard opens on the first click (no hover)", () => {
        const state = moreMenuToggleClick(moreMenuHoverEnter(moreMenuClosed, false));
        expect(state).toEqual({ hoverOpen: false, pinnedOpen: true });
    });

    it("traps focus only when pinned or focus is inside", () => {
        const hover = moreMenuHoverEnter(moreMenuClosed, true);
        expect(moreMenuTrapActive(hover, false)).toBe(false);
        expect(moreMenuTrapActive(hover, true)).toBe(true);
        expect(moreMenuTrapActive(moreMenuToggleClick(hover), false)).toBe(true);
        expect(moreMenuTrapActive(moreMenuClosed, true)).toBe(false);
    });
});

describe("footer copyright year", () => {
    it("uses Cairo's year at the boundary", () => {
        // 22:30 UTC on Dec 31 is already Jan 1 in Cairo.
        expect(getCairoYear(new Date("2026-12-31T22:30:00Z"))).toBe(2027);
        expect(getCairoYear(new Date("2026-12-31T21:30:00Z"))).toBe(2026);
    });

    it("shows a range only once the year moves past the start", () => {
        expect(copyrightYearLabel(2026, 2026)).toBe("2026");
        expect(copyrightYearLabel(2026, 2027)).toBe("2026–2027");
    });
});
