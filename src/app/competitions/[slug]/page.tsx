import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
    CompetitionSkeleton,
    CompetitionView,
} from "@/components/competitions/competition-view";
import { CompetitionStructuredData } from "@/components/seo/page-structured-data";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { getCompetitionBySlug, getCompetitions } from "@/lib/data";
import { getCompetitionFactLabels } from "@/lib/labels";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata, notFoundMetadata } from "@/lib/seo";

// Generation strategy at imported-data volume: every competition page is
// prerendered (146 pages), while team (1,783) and match (5,293) pages render
// on demand. News prerenders only the latest articles (see news/[slug]).
export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
    const competitions = await getCompetitions();
    return competitions.map((competition) => ({ slug: competition.slug }));
}

export async function generateMetadata({
    params,
}: {
    params: Promise<{ slug: string }>;
}): Promise<Metadata> {
    const { slug } = await params;

    const competition = await getCompetitionBySlug(slug);
    if (!competition) return notFoundMetadata();

    const facts = getCompetitionFactLabels(competition).join(" - ");

    return buildMetadata({
        title: competition.name,
        description: `${competition.name} (${facts}): الترتيب والمباريات والفرق.`,
        // The season selector (?season=...) is not a separate page, so it shares this canonical link
        path: routes.competition(competition.slug),
    });
}

// The route params and search params are passed down as promises and read inside <Suspense>,
// so the back link below can be prerendered while the competition streams in.
export default function CompetitionPage({
    params,
    searchParams,
}: {
    params: Promise<{ slug: string }>;
    searchParams: Promise<SearchParams>;
}) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <Link
                href={routes.competitions}
                className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-brand"
            >
                {/* The "forward" arrow turned around points back in a right-to-left layout */}
                <ArrowLeftIcon className="size-4 rotate-180" />
                العودة إلى البطولات
            </Link>

            <Suspense fallback={<CompetitionSkeleton />}>
                <CompetitionView params={params} searchParams={searchParams} />
            </Suspense>

            <Suspense fallback={null}>
                <CompetitionStructuredData params={params} />
            </Suspense>
        </main>
    );
}
