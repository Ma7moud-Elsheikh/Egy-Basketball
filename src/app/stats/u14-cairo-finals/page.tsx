import type { Metadata } from "next";
import { Suspense } from "react";
import { StatsPageView } from "@/components/stats/stats-page-view";
import { routes } from "@/lib/routes";
import { getPublicStatsPages } from "@/lib/server/content";
import { notFound } from "next/navigation";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "إحصائيات نهائيات منطقة القاهرة — ناشئين تحت 14 (26/27)",
    description:
        "إحصائيات لاعبي نهائيات منطقة القاهرة تحت 14 ناشئين 2026/2027 — كل فريق في جدوله: نقاط، ريباوند، أسيست، كفاءة (EF) وترتيب اللاعبين داخل الفريق — من كشوف لجنة الإحصاء الرسمية.",
    path: routes.u14CairoFinalsStats,
});

async function U14Content() {
    const pages = await getPublicStatsPages();
    const page = pages.find((candidate) => candidate.slug === "u14-cairo-finals");
    // Deleted/unpublished means gone: no seed resurrection of minors'
    // names after the dashboard deletes this page.
    if (!page) notFound();
    return <StatsPageView page={page} />;
}

export default function U14CairoFinalsStatsPage() {
    return (
        <Suspense fallback={<main className="mx-auto max-w-7xl px-4 py-8" />}>
            <U14Content />
        </Suspense>
    );
}
