import type { Metadata } from "next";
import { Suspense } from "react";
import { CoachesSkeleton, CoachesView } from "@/components/coaches/coaches-view";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "المدربون",
    description: "تعرّف على مدربي فرق كرة السلة المصرية وابحث عنهم بالاسم أو الفريق.",
    path: routes.coaches,
});

export default function CoachesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("coaches")}
                title="المدربون"
                description="ابحث عن أي مدرب بالاسم، أو صفّ المدربين حسب الفريق."
            />

            <Suspense fallback={<CoachesSkeleton />}>
                <CoachesView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
