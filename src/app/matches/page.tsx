import type { Metadata } from "next";
import { Suspense } from "react";
import arenaBanner from "@/assets/images/banner-arena.webp";
import { MatchesSkeleton, MatchesView } from "@/components/matches/matches-view";
import { PageBanner } from "@/components/ui/page-banner";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "المباريات",
    description: "جدول المباريات القادمة ونتائج المباريات السابقة في بطولات كرة السلة المصرية.",
    path: routes.matches,
});

// The search params are passed down as a promise and read inside <Suspense>,
// so the banner below can be prerendered while the content streams in.
export default function MatchesPage({
    searchParams,
}: {
    searchParams: Promise<SearchParams>;
}) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={arenaBanner}
                title="المباريات"
                description="تابع مباريات اليوم والمباريات القادمة والنتائج، وصفّها حسب البطولة أو الفريق أو الملعب."
            />

            <Suspense fallback={<MatchesSkeleton />}>
                <MatchesView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
