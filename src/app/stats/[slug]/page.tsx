import { notFound } from "next/navigation";
import { StatsPageView } from "@/components/stats/stats-page-view";
import { getPublicStatsPages } from "@/lib/server/content";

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
