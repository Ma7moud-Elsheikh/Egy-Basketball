import type { Metadata } from "next";
import { Suspense } from "react";
import { TeamsSkeleton, TeamsView } from "@/components/teams/teams-view";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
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
            <PageBanner
                image={artworkForSeed("teams")}
                title="الفرق"
                description="ابحث عن أي فريق بالاسم، أو صفّ الفرق حسب البطولة."
            />

            <Suspense fallback={<TeamsSkeleton />}>
                <TeamsView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
