import type { Metadata } from "next";
import { Suspense } from "react";
import { ClubsSkeleton, ClubsView } from "@/components/clubs/clubs-view";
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
            <h1 className="font-display text-4xl sm:text-5xl">الأندية</h1>
            <p className="mt-2 text-ink-muted">
                ابحث عن أي نادٍ بالاسم، أو صفّ الأندية حسب المحافظة.
            </p>

            <Suspense fallback={<ClubsSkeleton />}>
                <ClubsView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
