import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { getDataAvailability, getSitemapEntries } from "@/lib/data";
import { absoluteUrl } from "@/lib/seo";
import { getPublicStatsPages } from "@/lib/server/content";
import { sitemapSections } from "@/lib/sitemap-paths";

// Split sitemap (Stage 4): /sitemap.xml is the index (route handler
// in src/app/sitemap.xml/route.ts), sections live at /sitemaps/sitemap/<id>.xml (0 static+stats, 1 competitions/clubs/teams,
// 2 venues/coaches/players/news, 3+ match chunks). Which paths belong
// here (and which deliberately do not — form pages, search, following,
// contact) is defined once in src/lib/sitemap-paths.ts. Published stats
// pages are included; unpublished ones never are. robots.ts is
// untouched: it already points at /sitemap.xml, now the index.

async function loadSections() {
    const [entries, availability, statsPages] = await Promise.all([
        getSitemapEntries(),
        getDataAvailability(),
        // Stats pages live in dashboard content, not the data store.
        // A failure here must not take the whole sitemap down.
        getPublicStatsPages().catch(() => []),
    ]);
    // getPublicStatsPages returns published pages only.
    const statsSlugs = statsPages.map((page) => page.slug);
    return sitemapSections(
        entries,
        availability,
        siteConfig.seo.indexPlayerPages,
        statsSlugs,
    );
}

export async function generateSitemaps(): Promise<{ id: number }[]> {
    const sections = await loadSections();
    return sections.map((_, id) => ({ id }));
}

export default async function sitemap(props: {
    id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
    const id = Number.parseInt(await props.id, 10);
    const sections = await loadSections();
    const section = Number.isInteger(id) ? (sections[id] ?? []) : [];
    return section.map((entry) => ({
        url: absoluteUrl(entry.path),
        ...(entry.lastModified ? { lastModified: entry.lastModified } : {}),
    }));
}
