import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";
import { getPublicStatsPages } from "@/lib/server/content";

export const metadata: Metadata = buildMetadata({
    title: "الإحصائيات",
    description: "صفحات إحصائيات اللاعبين والفرق في البطولات المصرية، من الكشوف الرسمية.",
    path: routes.stats,
});

// Statistics centre: every published stats page from the database
// (the U14 page included when it exists there). No seed merge here:
// a stats page deleted in the dashboard — minors' names — must stay
// deleted, and a card must never link to a 404. /stats never 404s.
async function StatsIndexContent() {
    const pages = await getPublicStatsPages();
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("stats")}
                title="الإحصائيات"
                description="إحصائيات اللاعبين والفرق من الكشوف الرسمية، كل بطولة في صفحتها."
            />
            {pages.length === 0 ? (
                <EmptyState
                    className="mt-10"
                    title="لا توجد صفحات إحصائيات منشورة بعد"
                    description="ستظهر هنا صفحات الإحصائيات فور نشرها من لوحة التحكم."
                />
            ) : (
                <div className="mt-10 grid gap-4 md:grid-cols-2">
                    {pages.map((page) => (
                        <Link key={page.id} href={routes.statsPage(page.slug)}>
                            <Card variant="solid" className="flex h-full flex-col gap-2 p-6 transition-colors hover:border-brand/50">
                                <h2 className="font-display text-2xl">{page.title}</h2>
                                <p className="text-sm text-ink-muted">
                                    {page.teams.length} فرق ·{" "}
                                    {page.teams.reduce((sum, team) => sum + team.players.length, 0)} لاعب
                                    {page.season ? ` · موسم ${page.season}` : ""}
                                </p>
                                {page.updatedAt ? (
                                    <p className="text-sm text-ink-soft">آخر تحديث: {page.updatedAt}</p>
                                ) : null}
                            </Card>
                        </Link>
                    ))}
                </div>
            )}
        </main>
    );
}

export default function StatsIndexPage() {
    return (
        <Suspense fallback={<main className="mx-auto max-w-7xl px-4 py-8" />}>
            <StatsIndexContent />
        </Suspense>
    );
}
