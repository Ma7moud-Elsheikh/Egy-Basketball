import type { Metadata } from "next";
import { Suspense } from "react";
import {
    CompetitionsSkeleton,
    CompetitionsView,
} from "@/components/competitions/competitions-view";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "البطولات",
    description: "تصفح بطولات كرة السلة المصرية، حسب النوع والفئة العمرية والمحافظة.",
    path: routes.competitions,
});

export default function CompetitionsPage({
    searchParams,
}: {
    searchParams: Promise<SearchParams>;
}) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("competitions")}
                title="البطولات"
                description="تصفح كل البطولات، وادخل على أي بطولة لمتابعة الترتيب والمباريات والفرق."
            />

            <Suspense fallback={<CompetitionsSkeleton />}>
                <CompetitionsView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
