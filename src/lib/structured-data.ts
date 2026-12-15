import { siteConfig } from "@/config/site";
import { getMapLink, hasCoordinates } from "@/lib/maps";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/seo";
import { getSafeExternalUrl } from "@/lib/url";
import type { MatchStatus, MatchView, NewsView, Team, TeamView, Venue, VenueView } from "@/types";

// Builders for schema.org structured data (JSON-LD).
//
// PRIVACY: nothing here describes players or coaches. Many players are under 18,
// so persons are never added to structured data.

export type JsonLdObject = Record<string, unknown>;

const SPORT = "Basketball";

// There is no "finished" or "live" event status in schema.org: both are simply scheduled events.
const eventStatuses: Record<MatchStatus, string> = {
    scheduled: "https://schema.org/EventScheduled",
    live: "https://schema.org/EventScheduled",
    finished: "https://schema.org/EventScheduled",
    postponed: "https://schema.org/EventPostponed",
    cancelled: "https://schema.org/EventCancelled",
    forfeit: "https://schema.org/EventScheduled",
    awarded: "https://schema.org/EventScheduled",
    appeal_pending: "https://schema.org/EventScheduled",
};

function organizationReference(): JsonLdObject {
    return { "@type": "Organization", name: siteConfig.name, url: absoluteUrl(routes.home) };
}

// ---------------------------------------------------------------------------
// Site
// ---------------------------------------------------------------------------

export function websiteJsonLd(): JsonLdObject {
    return {
        "@type": "WebSite",
        name: siteConfig.name,
        alternateName: siteConfig.taglineAr,
        url: absoluteUrl(routes.home),
        description: siteConfig.description,
        inLanguage: "ar",
        publisher: organizationReference(),
    };
}

export function organizationJsonLd(): JsonLdObject {
    return {
        ...organizationReference(),
        description: siteConfig.description,
    };
}

// ---------------------------------------------------------------------------
// Breadcrumbs
// ---------------------------------------------------------------------------

export type Crumb = { name: string; path: string };

/** Breadcrumb trail: Home > section > page. */
export function breadcrumbJsonLd(crumbs: readonly Crumb[]): JsonLdObject {
    return {
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((crumb, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: crumb.name,
            item: absoluteUrl(crumb.path),
        })),
    };
}

/** The common three-step trail used by detail pages. */
export function detailCrumbs(sectionName: string, sectionPath: string, name: string, path: string): Crumb[] {
    return [
        { name: "الرئيسية", path: routes.home },
        { name: sectionName, path: sectionPath },
        { name, path },
    ];
}

// ---------------------------------------------------------------------------
// Places and teams
// ---------------------------------------------------------------------------

function venueLocation(venue: Venue, region?: string): JsonLdObject {
    return {
        "@type": "SportsActivityLocation",
        name: venue.name,
        address: {
            "@type": "PostalAddress",
            streetAddress: venue.address,
            ...(venue.area ? { addressLocality: venue.area } : {}),
            ...(region ? { addressRegion: region } : {}),
            addressCountry: "EG",
        },
        // Only when the venue really has coordinates
        ...(hasCoordinates(venue)
            ? {
                  geo: {
                      "@type": "GeoCoordinates",
                      latitude: venue.latitude,
                      longitude: venue.longitude,
                  },
              }
            : {}),
    };
}

function teamReference(team: Pick<Team, "name" | "slug">): JsonLdObject {
    return {
        "@type": "SportsTeam",
        name: team.name,
        url: absoluteUrl(routes.team(team.slug)),
        sport: SPORT,
    };
}

export function venueJsonLd(venue: VenueView): JsonLdObject {
    const mapLink = getMapLink(venue);

    return {
        ...venueLocation(venue, venue.governorate.name),
        url: absoluteUrl(routes.venue(venue.slug)),
        ...(mapLink ? { hasMap: mapLink } : {}),
    };
}

export function teamJsonLd(team: TeamView): JsonLdObject {
    // Only real web links are used for the logo
    const logo = getSafeExternalUrl(team.logoUrl);

    return {
        ...teamReference(team),
        ...(logo ? { logo } : {}),
        ...(team.club ? { parentOrganization: { "@type": "SportsOrganization", name: team.club.name } } : {}),
    };
}

// ---------------------------------------------------------------------------
// Matches and news
// ---------------------------------------------------------------------------

export function matchJsonLd(match: MatchView): JsonLdObject {
    return {
        "@type": "SportsEvent",
        name: `${match.homeTeam.name} ضد ${match.awayTeam.name}`,
        description: `${match.competition.name} - ${match.group.name}`,
        url: absoluteUrl(routes.match(match.id)),
        startDate: match.startsAt,
        eventStatus: eventStatuses[match.status],
        eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
        inLanguage: "ar",
        homeTeam: teamReference(match.homeTeam),
        awayTeam: teamReference(match.awayTeam),
        // No venue means no location: a place is never invented
        ...(match.venue
            ? {
                  location: {
                      ...venueLocation(match.venue),
                      url: absoluteUrl(routes.venue(match.venue.slug)),
                  },
              }
            : {}),
    };
}

/**
 * Structured data of an article written on this platform.
 * Returns null for articles from other websites (they have a source link):
 * the platform must not present someone else's article as its own.
 */
export function articleJsonLd(article: NewsView): JsonLdObject | null {
    if (article.sourceUrl || !article.body) return null;

    const url = absoluteUrl(routes.article(article.slug));
    const image = getSafeExternalUrl(article.imageUrl);

    return {
        "@type": "NewsArticle",
        headline: article.title,
        description: article.excerpt,
        datePublished: article.publishedAt,
        articleSection: article.category.name,
        inLanguage: "ar",
        url,
        mainEntityOfPage: url,
        author: organizationReference(),
        publisher: organizationReference(),
        ...(image ? { image } : {}),
    };
}
