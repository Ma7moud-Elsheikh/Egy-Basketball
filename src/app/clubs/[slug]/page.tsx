import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { clubLocationLabel } from "@/components/clubs/club-card";
import { ClubPageContent, ClubPageSkeleton } from "@/components/clubs/club-page-content";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { getClubBySlug } from "@/lib/data";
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
    });
}

// No generateStaticParams: with 444 clubs the pages render on demand,
// exactly like the team pages. The route params are passed down as a promise
// and read inside <Suspense>, so the back link can be prerendered first.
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
