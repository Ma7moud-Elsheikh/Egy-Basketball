import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
    CompetitionSkeleton,
    CompetitionView,
} from "@/components/competitions/competition-view";
import { CompetitionStructuredData } from "@/components/seo/page-structured-data";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { getCompetitionBySlug } from "@/lib/data";
import { genderLabels } from "@/lib/labels";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata, notFoundMetadata } from "@/lib/seo";

export async function generateMetadata({
    params,
}: {
    params: Promise<{ slug: string }>;
}): Promise<Metadata> {
    const { slug } = await params;

    const competition = await getCompetitionBySlug(slug);
    if (!competition) return notFoundMetadata();

    const facts = `${competition.ageGroup.label} - ${genderLabels[competition.gender]} - ${competition.governorate.name}`;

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
