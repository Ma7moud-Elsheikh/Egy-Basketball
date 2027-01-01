import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchSkeleton, SearchView } from "@/components/search/search-view";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

// Search result pages must not be indexed by search engines.
export const metadata: Metadata = buildMetadata({
    title: "البحث",
    description: "ابحث عن الأندية والفرق واللاعبين والمدربين والبطولات والملاعب والمباريات والأخبار وصفحات الإحصائيات.",
    path: routes.search,
    noIndex: true,
});

export default function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("search")}
                title="البحث"
                description="ابحث في كل الموقع مرة واحدة: الأندية والفرق واللاعبين والمدربين والبطولات والملاعب والمباريات والأخبار وصفحات الإحصائيات ولاعبيها."
            />

            <Suspense fallback={<SearchSkeleton />}>
                <SearchView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
