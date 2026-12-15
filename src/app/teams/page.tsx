import type { Metadata } from "next";
import { Suspense } from "react";
import { TeamsSkeleton, TeamsView } from "@/components/teams/teams-view";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "الفرق",
    description: "تصفح فرق كرة السلة المصرية وتابع مبارياتها ولاعبيها وأجهزتها الفنية.",
    path: routes.teams,
});

export default function TeamsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <h1 className="font-display text-4xl sm:text-5xl">الفرق</h1>
            <p className="mt-2 text-ink-muted">
                ابحث عن أي فريق بالاسم، أو صفّ الفرق حسب البطولة.
            </p>

            <Suspense fallback={<TeamsSkeleton />}>
                <TeamsView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
