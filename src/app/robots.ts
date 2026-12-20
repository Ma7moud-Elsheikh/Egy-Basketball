import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { absoluteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
    // Nothing is crawled on preview deployments, or while indexing is not allowed (fake data).
    // Vercel also adds a "noindex" header to previews: this is a second safeguard.
    if (process.env.VERCEL_ENV === "preview" || !siteConfig.seo.allowIndexing) {
        return { rules: [{ userAgent: "*", disallow: "/" }] };
    }

    // /search shows result pages that should not be indexed, and /admin
    // is the local dashboard — never crawlable.
    return {
        rules: [{ userAgent: "*", allow: "/", disallow: ["/search", "/admin"] }],
        sitemap: absoluteUrl("/sitemap.xml"),
    };
}
