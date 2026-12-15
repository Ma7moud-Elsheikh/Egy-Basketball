import type { Metadata } from "next";
import { Suspense } from "react";
import { CoachesSkeleton, CoachesView } from "@/components/coaches/coaches-view";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "المدربين",
    description: "تعرّف على مدربي فرق كرة السلة المصرية وابحث عنهم بالاسم أو الفريق.",
    path: routes.coaches,
});

export default function CoachesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <h1 className="font-display text-4xl sm:text-5xl">المدربين</h1>
            <p className="mt-2 text-ink-muted">ابحث عن أي مدرب بالاسم، أو صفّ المدربين حسب الفريق.</p>

            <Suspense fallback={<CoachesSkeleton />}>
                <CoachesView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
