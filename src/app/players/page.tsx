import type { Metadata } from "next";
import { Suspense } from "react";
import { PlayersSkeleton, PlayersView } from "@/components/players/players-view";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { siteConfig } from "@/config/site";
import type { SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

// PRIVACY: hidden from search engines until the client approves indexing player pages.
export const metadata: Metadata = buildMetadata({
    title: "اللاعبون",
    description: "تصفح لاعبي كرة السلة المصرية وابحث عنهم بالاسم أو الفريق أو المركز.",
    path: routes.players,
    noIndex: !siteConfig.seo.indexPlayerPages,
});

export default function PlayersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("players")}
                title="اللاعبون"
                description="ابحث عن أي لاعب بالاسم أو الفريق أو المركز. تعرض هذه الصفحة الاسم ورقم القميص والمركز فقط."
            />

            <Suspense fallback={<PlayersSkeleton />}>
                <PlayersView searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
