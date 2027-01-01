import { siteConfig } from "@/config/site";
import { getDataAvailability, getSitemapEntries } from "@/lib/data";
import { absoluteUrl } from "@/lib/seo";
import { getPublicStatsPages } from "@/lib/server/content";
import { sitemapSections } from "@/lib/sitemap-paths";

// Sitemap index (Stage 4): Next's generateSitemaps serves the sections
// at /sitemaps/sitemap/<id>.xml but does not generate the index, and
// robots.ts (untouched) advertises /sitemap.xml — so the index lives
// here as a plain route handler listing every section.

export async function GET(): Promise<Response> {
    const [entries, availability, statsPages] = await Promise.all([
        getSitemapEntries(),
        getDataAvailability(),
        getPublicStatsPages().catch(() => []),
    ]);
    const sections = sitemapSections(
        entries,
        availability,
        siteConfig.seo.indexPlayerPages,
        statsPages.map((page) => page.slug),
    );
    const body =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        sections
            .map(
                (_, id) =>
                    `<sitemap><loc>${absoluteUrl(`/sitemaps/sitemap/${id}.xml`)}</loc></sitemap>`,
            )
            .join("\n") +
        `\n</sitemapindex>\n`;
    return new Response(body, {
        headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=900, stale-while-revalidate=3600",
        },
    });
}
