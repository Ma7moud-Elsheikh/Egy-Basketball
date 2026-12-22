import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "الفرص",
    description: "اختبارات وتجارب أداء ووظائف كرة السلة في مصر، بعد مراجعة كل فرصة قبل نشرها.",
    path: routes.opportunities,
});

// Opportunities (الفرص): tryouts, auditions and jobs. Listings come from
// reviewed submissions only — none are invented here, so until the client
// data/backend arrives this page is the ready structure plus the posting
// form, with an honest empty state.
export default function OpportunitiesPage() {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("opportunities")}
                title="الفرص"
                description="اختبارات أندية، تجارب أداء، ووظائف في كرة السلة المصرية. كل فرصة تُراجَع قبل نشرها هنا."
            >
                <div className="mt-4">
                    <Button href={routes.postOpportunity} size="lg">
                        انشر فرصة
                    </Button>
                </div>
            </PageBanner>

            <EmptyState
                className="mt-10"
                title="لا توجد فرص منشورة حالياً"
                description="ستظهر هنا الفرص المعتمدة فور مراجعتها. لو عندك اختبارات أو تجربة أداء أو وظيفة، انشرها من زر «انشر فرصة»."
                action={<Button href={routes.postOpportunity}>انشر فرصة</Button>}
            />
        </main>
    );
}
