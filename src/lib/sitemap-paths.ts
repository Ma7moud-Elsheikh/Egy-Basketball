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
