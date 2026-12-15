import type { Metadata } from "next";
import { Suspense } from "react";
import { VenuesSkeleton, VenuesView } from "@/components/venues/venues-view";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "الملاعب",
    description: "تعرّف على ملاعب وصالات كرة السلة، مع العناوين والمواقع على الخريطة.",
    path: routes.venues,
});

export default function VenuesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <h1 className="font-display text-4xl sm:text-5xl">الملاعب</h1>
            <p className="mt-2 text-ink-muted">
                ابحث عن أي ملعب بالاسم أو العنوان، وشوف موقعه على الخريطة والمباريات اللي بتتلعب فيه.
            </p>

            <Suspense fallback={<VenuesSkeleton />}>
                <VenuesView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
