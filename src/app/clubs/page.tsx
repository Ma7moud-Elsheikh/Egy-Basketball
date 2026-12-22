import type { Metadata } from "next";
import { Suspense } from "react";
import { ClubsSkeleton, ClubsView } from "@/components/clubs/clubs-view";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "الأندية",
    description: "تصفح أندية كرة السلة المصرية، وتعرّف على فرق كل نادٍ ومبارياته وأخباره.",
    path: routes.clubs,
});

export default function ClubsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("clubs")}
                title="الأندية"
                description="ابحث عن أي نادٍ بالاسم، أو صفّ الأندية حسب المحافظة."
            />

            <Suspense fallback={<ClubsSkeleton />}>
                <ClubsView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
