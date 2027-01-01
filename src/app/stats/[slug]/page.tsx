import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StatsPageView } from "@/components/stats/stats-page-view";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";
import { getPublicStatsPages } from "@/lib/server/content";

// Per-page metadata (Stage 4: stats pages had none). Unknown slugs get
// a noIndex placeholder; the page itself answers a real 404.
export async function generateMetadata({
    params,
}: {
    params: Promise<{ slug: string }>;
}): Promise<Metadata> {
    const { slug } = await params;
    const pages = await getPublicStatsPages();
    const page = pages.find((candidate) => candidate.slug === slug);
    if (!page) {
        return buildMetadata({
            title: "الإحصائيات",
            path: routes.statsPage(slug),
            noIndex: true,
        });
    }
    return buildMetadata({
        title: page.title,
        description: [page.competition, page.season, page.source]
            .filter(Boolean)
            .join(" — "),
        path: routes.statsPage(page.slug),
    });
}

// Blocking route: an unknown slug must answer a real 404 status, which
// streaming behind <Suspense> cannot do once the shell has been sent.
export const instant = false;

// Stats page by slug from the database (seed fallback). Unknown slugs
// are a real 404 — never a silent fallback to another page.
export default async function StatsSlugPage({
    params,
}: {
    params: Promise<{ slug: string }>;
}) {
    const { slug } = await params;
    const pages = await getPublicStatsPages();
    const page = pages.find((candidate) => candidate.slug === slug);
    if (!page) notFound();
    return <StatsPageView page={page} />;
}
