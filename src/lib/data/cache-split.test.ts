import { describe, expect, it, vi } from "vitest";

import { ADMIN_COLLECTIONS } from "@/lib/admin/entity-schemas";
import type { AdminCollection } from "@/lib/admin/types";
import type { Dataset } from "./adapter";
import {
    cacheTagForCollection,
    COLLECTION_CACHE_TAG,
    CORE_CACHE_TAGS,
    invalidatePublicDatasetForCollection,
    invalidatePublicForEntity,
    NEWS_CACHE_TAG,
    publicPathsForEntity,
    PUBLIC_DATASET_CACHE_TAGS,
} from "./cache-tags";
import { splitDatasetNews, withNewsSlice } from "./db-rows";
import { buildStore, combineSliceOrigins } from "./store";

// The data layer reads the clock through "@/lib/time", which needs the
// Next.js runtime (same stub as data.test.ts / db-rows.test.ts).
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

// Cache split guard (2027-01-01): a dashboard save expires only the
// saved kind's tag, and news is a physically separate cache entry —
// so saving a news article must not expire any core tag (that was
// the bug: one tag for the whole dataset re-rendered every page on
// every save). Core kinds still share one entry; these tests pin
// the taxonomy and the slice split, not a core split that does not
// exist yet.

describe("collection -> cache tag mapping", () => {
    it("assigns every admin collection exactly its kind's tag", () => {
        const expected: Record<AdminCollection, string> = {
            governorates: "public-dataset:clubs-teams",
            competitions: "public-dataset:competitions",
            seasons: "public-dataset:competitions",
            stages: "public-dataset:competitions",
            groups: "public-dataset:competitions",
            participations: "public-dataset:competitions",
            clubs: "public-dataset:clubs-teams",
            teams: "public-dataset:clubs-teams",
            matches: "public-dataset:matches",
            venues: "public-dataset:venues",
            newsCategories: "public-dataset:news",
            news: "public-dataset:news",
        };
        // The mapping covers the dashboard's collection list exactly:
        // no collection without a tag, no tag for a phantom collection.
        expect(Object.keys(COLLECTION_CACHE_TAG).sort()).toEqual([...ADMIN_COLLECTIONS].sort());
        for (const collection of ADMIN_COLLECTIONS) {
            expect(cacheTagForCollection(collection)).toBe(expected[collection]);
        }
    });

    it("keeps the news tag out of the core entry's tags", () => {
        expect(NEWS_CACHE_TAG).toBe(PUBLIC_DATASET_CACHE_TAGS.news);
        expect(CORE_CACHE_TAGS).not.toContain(NEWS_CACHE_TAG);
        expect([...CORE_CACHE_TAGS].sort()).toEqual(
            [
                PUBLIC_DATASET_CACHE_TAGS.clubsTeams,
                PUBLIC_DATASET_CACHE_TAGS.competitions,
                PUBLIC_DATASET_CACHE_TAGS.matches,
                PUBLIC_DATASET_CACHE_TAGS.venues,
            ].sort(),
        );
        // Five distinct tags, one per kind.
        expect(new Set(Object.values(PUBLIC_DATASET_CACHE_TAGS)).size).toBe(5);
    });
});

describe("invalidatePublicDatasetForCollection", () => {
    it("a news save expires the news tag only, immediately", () => {
        const revalidateTag = vi.fn();
        invalidatePublicDatasetForCollection("news", revalidateTag);
        expect(revalidateTag).toHaveBeenCalledTimes(1);
        expect(revalidateTag).toHaveBeenCalledWith("public-dataset:news", { expire: 0 });
        for (const coreTag of CORE_CACHE_TAGS) {
            expect(revalidateTag).not.toHaveBeenCalledWith(coreTag, expect.anything());
        }
    });

    it("a news-category save also expires the news tag only", () => {
        const revalidateTag = vi.fn();
        invalidatePublicDatasetForCollection("newsCategories", revalidateTag);
        expect(revalidateTag.mock.calls).toEqual([["public-dataset:news", { expire: 0 }]]);
    });

    it.each([
        ["matches", "public-dataset:matches"],
        ["clubs", "public-dataset:clubs-teams"],
        ["teams", "public-dataset:clubs-teams"],
        ["governorates", "public-dataset:clubs-teams"],
        ["competitions", "public-dataset:competitions"],
        ["seasons", "public-dataset:competitions"],
        ["stages", "public-dataset:competitions"],
        ["groups", "public-dataset:competitions"],
        ["participations", "public-dataset:competitions"],
        ["venues", "public-dataset:venues"],
    ] as const)("a %s save expires %s only (never the news tag)", (collection, tag) => {
        const revalidateTag = vi.fn();
        invalidatePublicDatasetForCollection(collection, revalidateTag);
        expect(revalidateTag.mock.calls).toEqual([[tag, { expire: 0 }]]);
        expect(revalidateTag).not.toHaveBeenCalledWith(NEWS_CACHE_TAG, expect.anything());
    });
});

describe("public path invalidation (cached-404 guard)", () => {
    it("covers the entity page, its section, search and home", () => {
        expect(publicPathsForEntity("clubs", { id: "c1", slug: "test-club" })).toEqual([
            "/clubs/test-club",
            "/clubs",
            "/search",
            "/",
        ]);
        expect(publicPathsForEntity("teams", { id: "t1", slug: "test-team" })).toContain(
            "/teams/test-team",
        );
        expect(publicPathsForEntity("competitions", { id: "k1", slug: "test-comp" })).toContain(
            "/competitions/test-comp",
        );
        expect(publicPathsForEntity("news", { id: "n1", slug: "test-news" })).toContain(
            "/news/test-news",
        );
        expect(publicPathsForEntity("matches", { id: "m1" })).toContain("/matches/m1");
        expect(publicPathsForEntity("venues", { id: "v1", slug: "cairo-hall" })).toEqual([
            "/venues/cairo-hall",
            "/venues",
            "/matches",
            "/search",
            "/",
        ]);
    });

    it("a delete without a slug still clears section, search and home", () => {
        expect(publicPathsForEntity("clubs", { id: "c1" })).toEqual(["/clubs", "/search", "/"]);
    });

    it("invalidatePublicForEntity expires the tag and every path", () => {
        const revalidateTag = vi.fn();
        const revalidatePath = vi.fn();
        invalidatePublicForEntity(
            "clubs",
            { id: "c1", slug: "test-club" },
            revalidateTag,
            revalidatePath,
        );
        expect(revalidateTag.mock.calls).toEqual([["public-dataset:clubs-teams", { expire: 0 }]]);
        expect(revalidatePath.mock.calls.map((call) => call[0])).toEqual([
            "/clubs/test-club",
            "/clubs",
            "/search",
            "/",
            // Detail-route patterns: a cached 404 for a DIFFERENT
            // entity (pre-migration rows, round 3) must not survive
            // an unrelated save.
            "/clubs/[slug]",
            "/teams/[slug]",
            "/competitions/[slug]",
            "/news/[slug]",
            "/matches/[id]",
            "/venues/[slug]",
            "/api/search",
        ]);
        // Patterns carry the required "page" type; literal paths don't.
        expect(revalidatePath).toHaveBeenCalledWith("/clubs/[slug]", "page");
        expect(revalidatePath).toHaveBeenCalledWith("/news/[slug]", "page");
    });
});

function datasetWithNews(): Dataset {
    return {
        source: "imported",
        governorates: [],
        venues: [],
        competitions: [],
        seasons: [],
        stages: [],
        groups: [],
        clubs: [],
        teams: [],
        participations: [],
        people: [],
        roster: [],
        coachAssignments: [],
        newsCategories: [{ id: "cat-1", slug: "general", name: "عام" }],
        matches: [],
        matchFixtures: [],
        news: [
            {
                id: "news-1",
                slug: "news-1",
                title: "خبر الاختبار",
                excerpt: "ملخص",
                body: "نص",
                categoryId: "cat-1",
                competitionId: null,
                clubId: null,
                teamId: null,
                imageUrl: null,
                publishedAt: "2026-12-17T09:00:00+02:00",
                sourceName: null,
                sourceUrl: null,
            },
        ],
        newsFixtures: [],
    };
}

describe("news slice split", () => {
    it("core carries no articles or categories; the news slice carries both", () => {
        const dataset = datasetWithNews();
        const { core, news } = splitDatasetNews(dataset);
        expect(core.news).toEqual([]);
        expect(core.newsCategories).toEqual([]);
        expect(core.newsFixtures).toEqual([]);
        expect(news.news.map((article) => article.id)).toEqual(["news-1"]);
        expect(news.newsCategories.map((category) => category.id)).toEqual(["cat-1"]);
        // The input dataset is not mutated by splitting it.
        expect(dataset.news).toHaveLength(1);
        expect(dataset.newsCategories).toHaveLength(1);
    });

    it("reassembling core + news slice restores the full dataset for news readers", async () => {
        const { core, news } = splitDatasetNews(datasetWithNews());
        const store = buildStore(withNewsSlice(core, news), "database");
        const articles = await store.loadNews();
        expect(articles.map((article) => article.id)).toEqual(["news-1"]);
        // The article view joins its category from the slice.
        expect(store.buildNewsView(articles[0]).category.name).toBe("عام");
        expect(store.availability().counts.news).toBe(1);
    });

    it("the core store reports the exact news count from metadata, without articles", async () => {
        const { core } = splitDatasetNews(datasetWithNews());
        const store = buildStore(core, "database", { newsCount: 1 });
        expect(await store.loadNews()).toEqual([]);
        expect(store.newsCategories).toEqual([]);
        expect(store.availability().counts.news).toBe(1);
    });
});

describe("combineSliceOrigins (whole-local fallback, never a mix)", () => {
    it.each([
        ["database", "database", "database"],
        ["database", "local", "local"],
        ["local", "database", "local"],
        ["local", "local", "local"],
    ] as const)("core=%s + news=%s serves %s", (core, news, expected) => {
        expect(combineSliceOrigins(core, news)).toBe(expected);
    });
});
