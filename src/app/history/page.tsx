import type { Metadata } from "next";
import { artworkForSeed, EntityArtwork } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "التاريخ والأساطير",
    description: "تاريخ كرة السلة المصرية وأساطيرها، بقصص موثقة من مصادرها.",
    path: routes.history,
});

// History & legends (التاريخ والأساطير): no legend, record or date is
// invented here. The one documented story below is as titled on the
// client site 2026-12-19 (legend-mohamed-hassanein-omran); it links to
// the original instead of restating unverified details.
const gateways = [
    {
        title: "البطولات",
        description: "بطولات الموسم الحالي بمراحلها ومجموعاتها وترتيبها.",
        href: routes.competitions,
    },
    {
        title: "الأندية",
        description: "أندية كرة السلة المصرية وفرقها في كل الفئات.",
        href: routes.clubs,
    },
    {
        title: "الأخبار",
        description: "آخر تغطيات البطولات والمباريات والأندية.",
        href: routes.news,
    },
] as const;

export default function HistoryPage() {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("history")}
                title="التاريخ والأساطير"
                description="قصص كرة السلة المصرية وأساطيرها، تُنشر هنا موثقة من مصادرها فقط."
            />

            <Card variant="solid" className="mt-10 flex flex-col gap-3 p-6">
                <span className="inline-flex w-fit rounded-chip bg-brand/15 px-2.5 py-0.5 text-sm font-bold text-brand">
                    أسطورة موثقة
                </span>
                <h2 className="font-display text-2xl">
                    محمد حسنين عمران: رئيس الاتحاد المصري لكرة السلة ١٩٩٦–٢٠٠٠
                    ورئيس الاتحاد العربي
                </h2>
                <p className="leading-8 text-ink-soft">
                    قصة منشورة في مصدر العميل بتاريخ ١٩ ديسمبر ٢٠٢٦؛ تُقرأ
                    كاملة في مصدرها الأصلي، ولن ننشر أي قصة أو رقم قبل التأكد
                    من مصدره.
                </p>
                <div>
                    <a
                        href="https://egybasketball.com/p/legend-mohamed-hassanein-omran.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center rounded-chip bg-white/10 px-4 text-sm font-medium transition-colors hover:bg-white/15"
                    >
                        قراءة القصة في مصدرها الأصلي
                    </a>
                </div>
            </Card>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
                {gateways.map((gateway) => (
                    <Card key={gateway.href} variant="solid" className="flex flex-col p-6">
                        <EntityArtwork seed={gateway.title} label={gateway.title} className="mb-4 h-28 w-full" sizes="(min-width: 768px) 400px, 100vw" />
                        <h2 className="font-display text-2xl">{gateway.title}</h2>
                        <p className="mt-2 flex-1 leading-8 text-ink-soft">{gateway.description}</p>
                        <div className="mt-4">
                            <Button href={gateway.href} variant="secondary">
                                ادخل القسم
                            </Button>
                        </div>
                    </Card>
                ))}
            </div>
        </main>
    );
}
