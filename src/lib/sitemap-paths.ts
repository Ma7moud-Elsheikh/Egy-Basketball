// Single source of truth for which paths go into sitemap.xml.
// src/app/sitemap.ts renders exactly what allSitemapPaths() returns, and
// src/lib/data/sitemap.test.ts + scripts/audit-sitemap.mjs verify that
// every returned path opens a real page.
//
// Inclusion policy for static pages:
// - IN: public content and listing pages (home, matches, competitions,
//   teams, clubs, news, zones, opportunities, learn, history, alexandria,
//   about, faq, privacy, terms, the U14 stats page), plus the coaches /
//   venues / players listings only when the selected dataset actually has
//   that data (and player pages only when the client approves indexing
//   them — see siteConfig.seo.indexPlayerPages).
// - OUT (form pages, decided 2026-12-26 as the safer option): the
//   registration forms and the post-an-opportunity form collect personal
//   data and carry no indexable content of their own, so they stay out of
//   the sitemap. The pages themselves remain reachable by URL and linked
//   from the site; this only stops advertising them to crawlers.
// - OUT (utility / not ready): /search and /following are per-visitor
//   tools, and /contact stays out until the client supplies a real
//   contact method (same reason its nav link is hidden).
// Dynamic pages come from getSitemapEntries() (src/lib/data/sitemap.ts),
// which reads the same adapted dataset the pages resolve against, and
// every path is built with the routes.* helpers — club slugs in
// particular have exactly one source: the adapted clubs collection,
// rendered through routes.club(slug) everywhere.

import { routes } from "@/lib/routes";

/** Form pages deliberately excluded from the sitemap (see policy above). */
export const FORM_PAGE_PATHS: readonly string[] = [
    routes.register,
    routes.academy,
    routes.returnToBasket,
    routes.registerVenue,
    routes.postOpportunity,
];

export type SitemapAvailability = {
    hasPlayers: boolean;
    hasCoaches: boolean;
    hasVenues: boolean;
};

export type SitemapEntryIds = {
    competitions: readonly string[];
    clubs: readonly string[];
    teams: readonly string[];
    venues: readonly string[];
    coaches: readonly string[];
    players: readonly string[];
    matches: readonly string[];
    news: readonly string[];
};

export function staticSitemapPaths(
    availability: SitemapAvailability,
    indexPlayerPages: boolean,
): string[] {
    return [
        routes.home,
        routes.matches,
        routes.competitions,
        routes.teams,
        routes.clubs,
        // Player pages stay out until the client approves indexing them.
        // Sections with no data in the selected dataset stay out too.
        ...(indexPlayerPages && availability.hasPlayers ? [routes.players] : []),
        ...(availability.hasCoaches ? [routes.coaches] : []),
        ...(availability.hasVenues ? [routes.venues] : []),
        routes.news,
        routes.stats,
        routes.u14CairoFinalsStats,
        routes.zones,
        routes.opportunities,
        routes.learn,
        routes.history,
        routes.alexandria,
        routes.about,
        routes.faq,
        routes.privacy,
        routes.terms,
    ];
}

export function dynamicSitemapPaths(entries: SitemapEntryIds, indexPlayerPages: boolean): string[] {
    return [
        ...entries.competitions.map((slug) => routes.competition(slug)),
        ...entries.clubs.map((slug) => routes.club(slug)),
        ...entries.teams.map((slug) => routes.team(slug)),
        ...(indexPlayerPages ? entries.players.map((id) => routes.player(id)) : []),
        ...entries.coaches.map((id) => routes.coach(id)),
        ...entries.venues.map((slug) => routes.venue(slug)),
        ...entries.matches.map((id) => routes.match(id)),
        ...entries.news.map((slug) => routes.article(slug)),
    ];
}

/** Every sitemap path, de-duplicated, static pages first. */
export function allSitemapPaths(
    entries: SitemapEntryIds,
    availability: SitemapAvailability,
    indexPlayerPages: boolean,
): string[] {
    return [
        ...new Set([
            ...staticSitemapPaths(availability, indexPlayerPages),
            ...dynamicSitemapPaths(entries, indexPlayerPages),
        ]),
    ];
}

// ---------------------------------------------------------------------------
// Split sitemap (Stage 4): one file with thousands of URLs becomes
// sections served as /sitemap/<id>.xml behind the /sitemap.xml index
// (generateSitemaps in src/app/sitemap.ts). Matches — the collection
// that grows without bound — are chunked; news/matches carry real
// lastModified dates instead of none.
// ---------------------------------------------------------------------------

export const SITEMAP_MATCH_CHUNK = 5000;

export type SitemapDatedPath = { path: string; lastModified?: string };

export type SitemapSectionEntries = SitemapEntryIds & {
    matchUpdatedAt?: Record<string, string>;
    newsPublishedAt?: Record<string, string>;
};

/**
 * Ordered sitemap sections. Section ids are positional and stable:
 * 0 static + published stats pages, 1 competitions/clubs/teams,
 * 2 venues/coaches/players/news, 3+ match chunks of SITEMAP_MATCH_CHUNK.
 */
export function sitemapSections(
    entries: SitemapSectionEntries,
    availability: SitemapAvailability,
    indexPlayerPages: boolean,
    statsSlugs: readonly string[] = [],
): SitemapDatedPath[][] {
    const dated = (paths: string[]): SitemapDatedPath[] => paths.map((path) => ({ path }));
    const sections: SitemapDatedPath[][] = [
        dated([
            ...new Set([
                ...staticSitemapPaths(availability, indexPlayerPages),
                ...statsSlugs.map((slug) => routes.statsPage(slug)),
            ]),
        ]),
        dated([
            ...entries.competitions.map((slug) => routes.competition(slug)),
            ...entries.clubs.map((slug) => routes.club(slug)),
            ...entries.teams.map((slug) => routes.team(slug)),
        ]),
        [
            ...dated(entries.venues.map((slug) => routes.venue(slug))),
            ...dated(entries.coaches.map((id) => routes.coach(id))),
            ...(indexPlayerPages ? dated(entries.players.map((id) => routes.player(id))) : []),
            ...entries.news.map((slug) => ({
                path: routes.article(slug),
                lastModified: entries.newsPublishedAt?.[slug],
            })),
        ],
    ];
    for (let start = 0; start < entries.matches.length; start += SITEMAP_MATCH_CHUNK) {
        sections.push(
            entries.matches.slice(start, start + SITEMAP_MATCH_CHUNK).map((id) => ({
                path: routes.match(id),
                lastModified: entries.matchUpdatedAt?.[id],
            })),
        );
    }
    if (entries.matches.length === 0) sections.push([]);
    return sections;
}
