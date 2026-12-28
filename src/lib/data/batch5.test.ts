import { beforeAll, describe, expect, it, vi } from "vitest";
import {
    cleanTeamName,
    cleanVenueName,
    excerptFromBody,
    fixNameSpelling,
    fixNewsArticles,
    linkConfirmedTeams,
} from "./adapter";
import type { Club, NewsArticle, Team } from "@/types";

// Batch 5 (data cleanup): safe, confirmed fixes only — see
// docs/DATA_CLEANUP_REPORT_2026-12-26.md for the census behind the counts.

describe("batch 5 name normalization", () => {
    it("fixes observed OCR spelling damage in venue names", () => {
        expect(cleanVenueName("طالئع الجيش")).toBe("طلائع الجيش");
        expect(cleanVenueName("االهلي")).toBe("الأهلي");
        expect(cleanVenueName("بالتينيوم")).toBe("بلاتينيوم");
        expect(cleanVenueName("المصرية لالتصاالت")).toBe("المصرية للاتصالات");
        expect(cleanVenueName("مصر للتامين")).toBe("مصر للتأمين");
        expect(cleanVenueName("االنتاج الحربي")).toBe("الإنتاج الحربي");
    });

    it("gives venue names one suffix/abbreviation form", () => {
        expect(cleanVenueName("م.ش.الجزيرة")).toBe("مركز شباب الجزيرة");
        expect(cleanVenueName("م.ش.التجمع االول")).toBe("مركز شباب التجمع الأول");
        expect(cleanVenueName("(أ) المقاولون العرب")).toBe("المقاولون العرب (أ)");
        expect(cleanVenueName("(أ) بالتينيوم (ب)")).toBe("بلاتينيوم (أ) (ب)");
        expect(cleanVenueName("(ب) (ب) 15 مايو")).toBe("15 مايو (ب)");
        expect(cleanVenueName("هليوبوليس الشروق رئيس جلنة املسابقات")).toBe(
            "هليوبوليس الشروق",
        );
        expect(cleanVenueName("وادي دجلة المعادي المعادي")).toBe("وادي دجلة المعادي");
        expect(cleanVenueName("صالة 3 باستاد القاهرة الدولي")).toBe(
            "صالة 3 باستاد القاهرة الدولي",
        );
    });

    it("fixes the same damage in team and club names", () => {
        expect(cleanTeamName("طالئع الجيش (ب)")).toBe("طلائع الجيش (ب)");
        expect(cleanTeamName("االهلي (ب)")).toBe("الأهلي (ب)");
        expect(fixNameSpelling("بت وجيت")).toBe("بتروجيت");
        expect(fixNameSpelling("مرص للبت ول")).toBe("مصر للبترول");
    });
});

const club = (id: string, name: string): Club => ({
    id,
    slug: id,
    name,
    nameIsRecorded: true,
    regionLabel: null,
    declaredTeamCount: null,
    nameEn: null,
    governorateId: null,
    city: null,
    description: null,
    logoUrl: null,
});

const team = (id: string, name: string, clubId: string | null): Team => ({
    id,
    slug: id,
    name,
    nameEn: null,
    shortName: null,
    clubId,
    country: null,
    squadLabel: null,
    logoUrl: null,
});

describe("batch 5 confirmed team linking", () => {
    it("links only a unique exact club record behind a colour/region suffix", () => {
        const clubs = [club("c1", "الزمالك"), club("c2", "الأهلي"), club("c3", "الأهلي")];
        const teams = [
            team("t1", "الزمالك (أبيض)", null),
            team("t2", "الأهلي (أبيض)", null), // two same-named clubs: no guess
            team("t3", "فائز (1)", null), // bracket placeholder
            team("t4", "الزمالك", null), // no suffix: not the confirmed pattern
            team("t5", "الزمالك (أزرق)", "c1"), // already linked: untouched
        ];
        const linked = linkConfirmedTeams(teams, clubs);
        expect(linked.map((item) => item.clubId)).toEqual(["c1", null, null, null, "c1"]);
    });
});

const article = (slug: string, title: string, excerpt: string, body: string): NewsArticle => ({
    id: slug,
    slug,
    title,
    excerpt,
    body,
    categoryId: "news-cat-general",
    competitionId: null,
    clubId: null,
    teamId: null,
    imageUrl: null,
    publishedAt: "2026-12-01T00:00:00.000Z",
    sourceName: null,
    sourceUrl: null,
});

describe("batch 5 news excerpt/category repairs", () => {
    it("regenerates excerpts pasted from another article, from the own body", () => {
        const shared = "مقتطف من خبر آخر تمامًا";
        const fixed = fixNewsArticles([
            article("a", "عنوان أول", shared, "جسم الخبر الأول يبدأ هنا. وتفاصيل أخرى."),
            article("b", "عنوان ثانٍ", shared, "جسم الخبر الثاني مختلف. وتفاصيل أخرى."),
            article("c", "عنوان ثالث", "مقتطف سليم", "جسم ثالث."),
        ]);
        expect(fixed[0].excerpt).toContain("جسم الخبر الأول");
        expect(fixed[1].excerpt).toContain("جسم الخبر الثاني");
        expect(fixed[2].excerpt).toBe("مقتطف سليم");
    });

    it("keeps same-title duplicates and caps long excerpts", () => {
        const fixed = fixNewsArticles([
            article("a", "نفس العنوان", "مقتطف", "جسم."),
            article("b", "نفس العنوان", "مقتطف", "جسم."),
        ]);
        expect(fixed.every((item) => item.excerpt === "مقتطف")).toBe(true);
        expect(excerptFromBody("كلمة ".repeat(100))?.length).toBeLessThanOrEqual(221);
        expect(excerptFromBody(null)).toBeNull();
    });
});

// Real imported dataset: the census counts after the safe fixes.
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-12-15T10:00:00Z") };
});

type DataLayer = typeof import("@/lib/data");
let data: DataLayer;

beforeAll(async () => {
    vi.stubEnv("DATA_SOURCE", "imported");
    vi.resetModules();
    data = await import("@/lib/data");
});

describe("batch 5 on the real imported data", () => {
    it("links the 21 confirmed teams and leaves 373 honestly unlinked", async () => {
        const seed = await data.getAdminSeed();
        expect(seed.teams).toHaveLength(2207);
        expect(seed.teams.filter((item) => !item.clubId)).toHaveLength(373);
        const zamalek = seed.clubs.find((item) => item.slug === "club-c127");
        expect(
            seed.teams.filter(
                (item) => item.name.startsWith("الزمالك (") && item.clubId === zamalek?.id,
            ).length,
        ).toBeGreaterThan(0);
    });

    it("shows no OCR-garbled venue, team or club name", async () => {
        const garble = /(طالئع|االهلي|بالتينيوم|لالتصاالت|االنتاج|جلنة|املسابقات|مرص)/;
        const venues = await data.getAllVenues();
        expect(venues).toHaveLength(108);
        expect(venues.filter((venue) => garble.test(venue.name))).toEqual([]);
        const seed = await data.getAdminSeed();
        expect(seed.teams.filter((item) => garble.test(item.name))).toEqual([]);
        expect(seed.clubs.filter((item) => garble.test(item.name))).toEqual([]);
    });

    it("regenerates the 8 pasted excerpts and fixes the 3 categories", async () => {
        const seed = await data.getAdminSeed();
        const bySlug = new Map(seed.news.map((item) => [item.slug, item]));
        expect(bySlug.get("news-dk-u18-girls-leaders-2026-12-23")?.categoryId).toBe(
            "news-cat-youth",
        );
        expect(bySlug.get("news-dk-u18-girls-leaders-2026-12-23")?.excerpt).toContain(
            "جزيرة الورد",
        );
        expect(bySlug.get("news-ebf-players-committee-2026-12-23")?.categoryId).toBe(
            "news-cat-general",
        );
        expect(bySlug.get("news-lebanon-world-cup-2027-qualification")?.categoryId).toBe(
            "news-cat-international",
        );
        expect(bySlug.get("news-wbla-ahly-fba-result-2026-12-13")?.excerpt).toContain(
            "الأهلي المصري",
        );
        expect(bySlug.get("news-first-women-round8-2026-12-12")?.excerpt).toContain(
            "الجولة الثامنة",
        );
        // No excerpt is shared across different titles any more.
        const titlesByExcerpt = new Map<string, Set<string>>();
        for (const item of seed.news) {
            const titles = titlesByExcerpt.get(item.excerpt) ?? new Set<string>();
            titles.add(item.title);
            titlesByExcerpt.set(item.excerpt, titles);
        }
        expect([...titlesByExcerpt.values()].filter((titles) => titles.size > 1)).toEqual([]);
    });

    it("keeps same-named club records unmerged (display dedupe only)", async () => {
        const seed = await data.getAdminSeed();
        expect(seed.clubs).toHaveLength(574);
        expect(seed.clubs.filter((item) => item.name === "الأهلي").length).toBeGreaterThan(1);
        expect(seed.clubs.filter((item) => !item.governorateId)).toHaveLength(266);
    });
});
