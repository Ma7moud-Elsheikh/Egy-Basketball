import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { clubLocationLabel } from "@/components/clubs/club-card";
import { ClubPageContent, ClubPageSkeleton } from "@/components/clubs/club-page-content";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { getClubBySlug, getSitemapEntries } from "@/lib/data";
import { routes } from "@/lib/routes";
import { buildMetadata, notFoundMetadata } from "@/lib/seo";

export async function generateMetadata({
    params,
}: {
    params: Promise<{ slug: string }>;
}): Promise<Metadata> {
    const { slug } = await params;

    const club = await getClubBySlug(slug);
    if (!club) return notFoundMetadata();

    const location = clubLocationLabel(club);

    return buildMetadata({
        title: club.name,
        description:
            club.description ??
            `${club.name}${location ? ` (${location})` : ""}: فرق النادي ومبارياته القادمة وأحدث نتائجه وأخباره.`,
        path: routes.club(club.slug),
        image: club.logoUrl,
    });
}

// Every club the sitemap advertises is prerendered, so its metadata
// (title/description/canonical) is in the very first response instead of
// streaming in behind the skeleton. The slug list is the sitemap's own
// (getSitemapEntries: clubs with a recorded name, from the same adapted
// collection getClubBySlug resolves against), so sitemap slugs and
// prerendered club pages can never drift apart. Nameless source records
// are not prerendered or advertised; their pages still render on demand
// (dynamicParams keeps its default, true) with a fallback label, and the
// <Suspense> skeleton below remains the intentional loading shape for
// those and for client-side transitions.
export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
    // Core slice only: the club slug list must not depend on the news
    // cache tag (a news save should not re-render club pages through
    // this path; the club-news section reads news on its own).
    const entries = await getSitemapEntries({ includeNews: false });
    return entries.clubs.map((slug) => ({ slug }));
}

export default function ClubPage({ params }: { params: Promise<{ slug: string }> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <Link
                href={routes.clubs}
                className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-brand"
            >
                {/* The "forward" arrow turned around points back in a right-to-left layout */}
                <ArrowLeftIcon className="size-4 rotate-180" />
                العودة إلى الأندية
            </Link>

            <Suspense fallback={<ClubPageSkeleton />}>
                <ClubPageContent params={params} />
            </Suspense>
        </main>
    );
}
