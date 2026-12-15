import type { Metadata } from "next";
import { Suspense } from "react";
import { PlayersSkeleton, PlayersView } from "@/components/players/players-view";
import { siteConfig } from "@/config/site";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

// PRIVACY: hidden from search engines until the client approves indexing player pages.
export const metadata: Metadata = buildMetadata({
    title: "اللاعبين",
    description: "تصفح لاعبي كرة السلة المصرية وابحث عنهم بالاسم أو الفريق أو المركز.",
    path: routes.players,
    noIndex: !siteConfig.seo.indexPlayerPages,
});

export default function PlayersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <h1 className="font-display text-4xl sm:text-5xl">اللاعبين</h1>
            <p className="mt-2 text-ink-muted">
                ابحث عن أي لاعب بالاسم أو الفريق أو المركز. تعرض هذه الصفحة الاسم ورقم القميص
                والمركز فقط.
            </p>

            <Suspense fallback={<PlayersSkeleton />}>
                <PlayersView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
