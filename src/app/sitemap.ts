import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { getDataAvailability, getSitemapEntries } from "@/lib/data";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/seo";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const entries = await getSitemapEntries();
    const availability = getDataAvailability();

    const paths: string[] = [
        routes.home,
        routes.matches,
        routes.competitions,
        routes.teams,
        routes.clubs,
        // Player pages stay out of the sitemap until the client approves indexing them.
        // Sections with no data in the selected dataset stay out too.
        ...(siteConfig.seo.indexPlayerPages && availability.hasPlayers
            ? [routes.players]
            : []),
        ...(availability.hasCoaches ? [routes.coaches] : []),
        ...(availability.hasVenues ? [routes.venues] : []),
        routes.news,
        routes.u14CairoFinalsStats,
        routes.zones,
        routes.opportunities,
        routes.learn,
        routes.history,
        routes.alexandria,
        routes.academy,
        routes.returnToBasket,
        routes.register,
        routes.registerVenue,
        routes.postOpportunity,
        routes.about,
        routes.faq,
        routes.privacy,
        routes.terms,
        ...entries.competitions.map((slug) => routes.competition(slug)),
        ...entries.clubs.map((slug) => routes.club(slug)),
        ...entries.teams.map((slug) => routes.team(slug)),
        ...(siteConfig.seo.indexPlayerPages
            ? entries.players.map((id) => routes.player(id))
            : []),
        ...entries.coaches.map((id) => routes.coach(id)),
        ...entries.venues.map((slug) => routes.venue(slug)),
        ...entries.matches.map((id) => routes.match(id)),
        ...entries.news.map((slug) => routes.article(slug)),
    ];

    return paths.map((path) => ({ url: absoluteUrl(path) }));
}
