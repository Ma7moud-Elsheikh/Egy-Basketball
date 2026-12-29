import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { getDataAvailability, getSitemapEntries } from "@/lib/data";
import { absoluteUrl } from "@/lib/seo";
import { allSitemapPaths } from "@/lib/sitemap-paths";

// Which paths belong here (and which deliberately do not — form pages,
// search, following, contact) is defined once in src/lib/sitemap-paths.ts.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const entries = await getSitemapEntries();
    const paths = allSitemapPaths(entries, await getDataAvailability(), siteConfig.seo.indexPlayerPages);

    return paths.map((path) => ({ url: absoluteUrl(path) }));
}
