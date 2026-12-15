import type { Metadata } from "next";
import { Suspense } from "react";
import {
    CompetitionsSkeleton,
    CompetitionsView,
} from "@/components/competitions/competitions-view";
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
            <h1 className="font-display text-4xl sm:text-5xl">البطولات</h1>
            <p className="mt-2 text-ink-muted">
                تصفح كل البطولات، وادخل على أي بطولة لمتابعة الترتيب والمباريات والفرق.
            </p>

            <Suspense fallback={<CompetitionsSkeleton />}>
                <CompetitionsView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
