import type { Metadata } from "next";
import { Suspense } from "react";
import arenaBanner from "@/assets/images/banner-arena.webp";
import { NewsSkeleton, NewsView } from "@/components/news/news-view";
import { PageBanner } from "@/components/ui/page-banner";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "الأخبار",
    description: "آخر أخبار كرة السلة المصرية: البطولات والمباريات والملاعب.",
    path: routes.news,
});

export default function NewsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={arenaBanner}
                title="الأخبار"
                description="تابع آخر أخبار كرة السلة المصرية، وصفّها حسب التصنيف أو ابحث عن خبر معيّن."
            />

            <Suspense fallback={<NewsSkeleton />}>
                <NewsView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
