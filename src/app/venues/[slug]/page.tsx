import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { VenueStructuredData } from "@/components/seo/page-structured-data";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { VenuePageContent, VenuePageSkeleton } from "@/components/venues/venue-page-content";
import { getVenueBySlug } from "@/lib/data";
import { routes } from "@/lib/routes";
import { buildMetadata, notFoundMetadata } from "@/lib/seo";

export async function generateMetadata({
    params,
}: {
    params: Promise<{ slug: string }>;
}): Promise<Metadata> {
    const { slug } = await params;

    const venue = await getVenueBySlug(slug);
    if (!venue) return notFoundMetadata();

    const place = [venue.address, venue.area, venue.governorate.name].filter(Boolean).join("، ");

    return buildMetadata({
        title: venue.name,
        description: `${venue.name}، ${place}. الموقع على الخريطة والمباريات في هذا الملعب.`,
        path: routes.venue(venue.slug),
    });
}

// The route params are passed down as a promise and read inside <Suspense>,
// so the back link below can be prerendered while the venue streams in.
export default function VenuePage({ params }: { params: Promise<{ slug: string }> }) {
    return (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
            <Link
                href={routes.venues}
                className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-brand"
            >
                {/* The "forward" arrow turned around points back in a right-to-left layout */}
                <ArrowLeftIcon className="size-4 rotate-180" />
                العودة إلى الملاعب
            </Link>

            <Suspense fallback={<VenuePageSkeleton />}>
                <VenuePageContent params={params} />
            </Suspense>

            <Suspense fallback={null}>
                <VenueStructuredData params={params} />
            </Suspense>
        </main>
    );
}
