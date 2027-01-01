// Cache-tag taxonomy for the public dataset (Next 16 Cache
// Components). Pure module: no Next.js, no database imports, so the
// collection -> tag mapping and the invalidation choice are unit
// tested directly (cache-split.test.ts). The entities route is the
// one importer outside src/lib/data, for invalidation only.
//
// Why per-kind tags: the public dataset used to be ONE 'use cache'
// entry under ONE tag, so saving a single news article expired the
// entry every page reads and the whole site re-rendered. Now each
// content kind has its own tag and a dashboard save expires only the
// saved kind's tag with { expire: 0 } (immediate visibility).
//
// What is actually split today — stated plainly so nobody over-reads
// this: NEWS is a physically separate cache entry (see db-source.ts:
// loadNewsSliceCached vs loadCoreDatasetCached), so a news save no
// longer forces match/club/team/competition/venue pages to
// re-render. The remaining kinds (competitions, clubs/teams,
// matches, venues) still share ONE core entry carrying all core tags,
// because public pages join them together (a match view needs its
// teams, competition and venue; standings need groups, participations
// and matches). Saving any core kind therefore still expires the
// whole core entry. Their separate tags are the ready-made seams for
// a future split of the core itself; they do not reduce re-renders
// between core kinds yet, and this module does not claim otherwise.
//
// Stats/banners/opportunities keep their own pre-existing tags in
// src/lib/server/content.ts and opportunities.ts — untouched here.

import type { AdminCollection } from "@/lib/admin/types";

export const PUBLIC_DATASET_CACHE_TAGS = {
    /** competitions + seasons + stages + groups + participations */
    competitions: "public-dataset:competitions",
    /** clubs + teams + governorates */
    clubsTeams: "public-dataset:clubs-teams",
    /** matches */
    matches: "public-dataset:matches",
    /** venues */
    venues: "public-dataset:venues",
    /** news articles + news categories */
    news: "public-dataset:news",
} as const;

export type PublicDatasetCacheTag =
    (typeof PUBLIC_DATASET_CACHE_TAGS)[keyof typeof PUBLIC_DATASET_CACHE_TAGS];

/**
 * Tags carried by the core cache entry (everything except news).
 * A save to any of these kinds expires the core entry; a news save
 * must never touch them.
 */
export const CORE_CACHE_TAGS: readonly PublicDatasetCacheTag[] = [
    PUBLIC_DATASET_CACHE_TAGS.competitions,
    PUBLIC_DATASET_CACHE_TAGS.clubsTeams,
    PUBLIC_DATASET_CACHE_TAGS.matches,
    PUBLIC_DATASET_CACHE_TAGS.venues,
];

/** The one tag carried by the separate news cache entry. */
export const NEWS_CACHE_TAG: PublicDatasetCacheTag = PUBLIC_DATASET_CACHE_TAGS.news;

/**
 * Which tag a dashboard save of each admin collection expires.
 * Exhaustive over AdminCollection: adding a collection without
 * assigning it a tag is a type error, not a silent stale page.
 */
export const COLLECTION_CACHE_TAG: Record<AdminCollection, PublicDatasetCacheTag> = {
    governorates: PUBLIC_DATASET_CACHE_TAGS.clubsTeams,
    competitions: PUBLIC_DATASET_CACHE_TAGS.competitions,
    seasons: PUBLIC_DATASET_CACHE_TAGS.competitions,
    stages: PUBLIC_DATASET_CACHE_TAGS.competitions,
    groups: PUBLIC_DATASET_CACHE_TAGS.competitions,
    participations: PUBLIC_DATASET_CACHE_TAGS.competitions,
    clubs: PUBLIC_DATASET_CACHE_TAGS.clubsTeams,
    teams: PUBLIC_DATASET_CACHE_TAGS.clubsTeams,
    matches: PUBLIC_DATASET_CACHE_TAGS.matches,
    venues: PUBLIC_DATASET_CACHE_TAGS.venues,
    newsCategories: PUBLIC_DATASET_CACHE_TAGS.news,
    news: PUBLIC_DATASET_CACHE_TAGS.news,
};

export function cacheTagForCollection(collection: AdminCollection): PublicDatasetCacheTag {
    return COLLECTION_CACHE_TAG[collection];
}

type RevalidateTag = (tag: string, profile: { expire: number }) => void;

/**
 * Expires exactly the saved collection's tag, immediately
 * ({ expire: 0 }: the next public request must see the edit or the
 * deletion — "max" served stale while revalidating, which hid new
 * entities and kept deleted ones visible, 2026-12-30 test). Takes
 * the revalidate function as a parameter so tests can assert with a
 * mock that e.g. a news save touches the news tag and no core tag;
 * the entities route passes Next's revalidateTag.
 */
export function invalidatePublicDatasetForCollection(
    collection: AdminCollection,
    revalidateTag: RevalidateTag,
): void {
    revalidateTag(cacheTagForCollection(collection), { expire: 0 });
}

type RevalidatePath = (path: string, type?: "page" | "layout") => void;

/**
 * Dynamic detail-route patterns cleared on EVERY dashboard save.
 * Literal-path invalidation only clears the saved entity's own page;
 * a 404 cached for a DIFFERENT entity during a degraded window
 * (pre-migration rows, 2027-01-01 round 3: dashboard-visible
 * competition/club/news/team 404'd publicly and missed search while
 * a newly saved club appeared instantly) survived every unrelated
 * save. Pattern invalidation marks matching pages for re-render on
 * next visit only, so ISR writes stay bounded by real traffic.
 */
export const PUBLIC_DETAIL_ROUTE_PATTERNS: readonly string[] = [
    "/clubs/[slug]",
    "/teams/[slug]",
    "/competitions/[slug]",
    "/news/[slug]",
    "/matches/[id]",
    "/venues/[slug]",
];

/**
 * Public paths a saved/deleted entity can appear on, for explicit
 * path invalidation beside the tag expiry above. Why both: a direct
 * visit to a new entity's page during a degraded-data window can
 * cache a 404 for that exact path, and expiring the dataset tag does
 * not necessarily clear a cached not-found response (2027-01-01 QA:
 * club/team/news/competition pages 404'd on direct open while search
 * and navigation already found them). revalidatePath on the literal
 * path forces the next visit to re-render it. Section, home and
 * search paths are included for the same reason; marking a path
 * costs nothing until it is next visited, so ISR writes stay bounded
 * by real traffic. Pure: unit-tested.
 */
export function publicPathsForEntity(
    collection: AdminCollection,
    entity: { id: string; slug?: unknown },
): string[] {
    const slug =
        typeof entity.slug === "string" && entity.slug ? encodeURIComponent(entity.slug) : null;
    switch (collection) {
        case "clubs":
            return [...(slug ? [`/clubs/${slug}`] : []), "/clubs", "/search", "/"];
        case "teams":
            return [...(slug ? [`/teams/${slug}`] : []), "/teams", "/search", "/"];
        case "competitions":
            return [...(slug ? [`/competitions/${slug}`] : []), "/competitions", "/search", "/"];
        case "matches":
            return [`/matches/${encodeURIComponent(entity.id)}`, "/matches", "/search", "/"];
        case "venues":
            // Match pages render the venue, so /matches clears too.
            return [...(slug ? [`/venues/${slug}`] : []), "/venues", "/matches", "/search", "/"];
        case "news":
            return [...(slug ? [`/news/${slug}`] : []), "/news", "/search", "/"];
        case "newsCategories":
            return ["/news", "/search"];
        case "seasons":
        case "stages":
        case "groups":
        case "participations":
            return ["/competitions", "/matches", "/search", "/"];
        case "governorates":
            return ["/zones", "/clubs", "/search"];
    }
}

/** Expires the saved kind's tag AND its public paths (see above). */
export function invalidatePublicForEntity(
    collection: AdminCollection,
    entity: { id: string; slug?: unknown },
    revalidateTag: RevalidateTag,
    revalidatePath: RevalidatePath,
): void {
    invalidatePublicDatasetForCollection(collection, revalidateTag);
    for (const path of publicPathsForEntity(collection, entity)) {
        revalidatePath(path);
    }
    // Clear cached 404s for other entities too (see patterns above),
    // plus the suggestion API whose CDN answer can predate the save.
    for (const pattern of PUBLIC_DETAIL_ROUTE_PATTERNS) {
        revalidatePath(pattern, "page");
    }
    revalidatePath("/api/search");
}
