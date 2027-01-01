import type { Metadata } from "next";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { routes } from "@/lib/routes";
import { bannerSlotByKey, serviceBannerKey } from "@/lib/banner-slots";
import { getPublicBannerOverrides } from "@/lib/server/content";
import { getApprovedOpportunities } from "@/lib/server/opportunities";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "الفرص",
    description: "اختبارات وتجارب أداء ووظائف كرة السلة في مصر، بعد مراجعة كل فرصة قبل نشرها.",
    path: routes.opportunities,
});

// Opportunities (الفرص): tryouts, auditions and jobs. Listings come from
// reviewed submissions and documented source announcements only — none are
// invented here. The Qatar 2027 volunteering call below is as published on
// the client site 2026-12-22 (news-qatar-2027-volunteering); it links to
// the original announcement instead of restating unverified details.
async function OpportunitiesPageContent() {
    const [approved, bannerOverrides] = await Promise.all([
        getApprovedOpportunities(),
        getPublicBannerOverrides(),
    ]);
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={
                    bannerOverrides[serviceBannerKey("الفرص")] ??
                    bannerSlotByKey(serviceBannerKey("الفرص"))?.defaultImage ??
                    artworkForSeed("opportunities")
                }
                title="الفرص"
                description="اختبارات أندية، تجارب أداء، ووظائف في كرة السلة المصرية. كل فرصة تُراجَع قبل نشرها هنا."
            >
                <div className="mt-4">
                    <Button href={routes.postOpportunity} size="lg">
                        انشر فرصة
                    </Button>
                </div>
            </PageBanner>

            <Card variant="solid" className="mt-10 flex flex-col gap-3 p-6">
                <span className="inline-flex w-fit rounded-chip bg-brand/15 px-2.5 py-0.5 text-sm font-bold text-brand">
                    تطوع
                </span>
                <h2 className="font-display text-2xl">
                    كأس العالم لكرة السلة ٢٠٢٧: فتح باب التطوع حتى ٢٦ يناير ٢٠٢٧
                </h2>
                <p className="leading-8 text-ink-soft">
                    اللجنة المحلية المنظمة لبطولة كأس العالم لكرة السلة ٢٠٢٧ في
                    قطر تستقبل طلبات التطوع من داخل قطر وخارجها حتى ٢٦ يناير
                    ٢٠٢٧، والسن الأدنى ٢٠ سنة، والتسجيل عبر منصة الأدعم للعمل
                    التطوعي — كما هو منشور في مصدر الإعلان.
                </p>
                <div>
                    <Button href={routes.article("news-qatar-2027-volunteering")}>
                        تفاصيل الإعلان ومصدره
                    </Button>
                </div>
            </Card>

            {approved.map((opportunity) => (
                <Card key={opportunity.id} variant="solid" className="mt-6 flex flex-col gap-3 p-6">
                    <span className="inline-flex w-fit rounded-chip bg-brand/15 px-2.5 py-0.5 text-sm font-bold text-brand">
                        {opportunity.kind}
                        {opportunity.governorate ? ` — ${opportunity.governorate}` : ""}
                    </span>
                    <h2 className="font-display text-2xl">{opportunity.title}</h2>
                    {opportunity.description.split("\n").filter(Boolean).map((line) => (
                        <p key={line} className="leading-8 text-ink-soft">{line}</p>
                    ))}
                </Card>
            ))}

            <EmptyState
                className="mt-6"
                title="فرص أخرى؟"
                description="ستظهر هنا الفرص المعتمدة فور مراجعتها. لو عندك اختبارات أو تجربة أداء أو وظيفة، انشرها من زر «انشر فرصة»."
                action={<Button href={routes.postOpportunity}>انشر فرصة</Button>}
            />
        </main>
    );
}

export default function OpportunitiesPage() {
    return (
        <Suspense fallback={<main className="mx-auto max-w-7xl px-4 py-8" />}>
            <OpportunitiesPageContent />
        </Suspense>
    );
}
