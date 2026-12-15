import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchSkeleton, SearchView } from "@/components/search/search-view";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

// Search result pages must not be indexed by search engines.
export const metadata: Metadata = buildMetadata({
    title: "البحث",
    description: "ابحث عن الفرق واللاعبين والمدربين والبطولات والملاعب والمباريات والأخبار.",
    path: routes.search,
    noIndex: true,
});

export default function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <h1 className="font-display text-4xl sm:text-5xl">البحث</h1>
            <p className="mt-2 text-ink-muted">
                ابحث في كل الموقع مرة واحدة: الفرق واللاعبين والمدربين والبطولات والملاعب
                والمباريات والأخبار.
            </p>

            <Suspense fallback={<SearchSkeleton />}>
                <SearchView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
