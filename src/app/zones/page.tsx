import type { Metadata } from "next";
import { Suspense } from "react";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { ZonesView } from "@/components/zones/zones-view";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "المناطق",
    description: "بطولات مناطق كرة السلة المصرية حسب المحافظة، مع البطولات الدولية و3×3.",
    path: routes.zones,
});

export default function ZonesPage() {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("zones")}
                title="المناطق"
                description="بطولات كل منطقة حسب المحافظة، وأنديتها المسجلة، إضافة إلى البطولات الدولية وبطولات 3×3."
            />

            <Suspense fallback={<SectionSkeleton cards={4} gridClassName="lg:grid-cols-2" />}>
                <ZonesView />
            </Suspense>
        </main>
    );
}
