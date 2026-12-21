import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "التاريخ والأساطير",
    description: "تاريخ كرة السلة المصرية وأساطيرها، بقصص موثقة من مصادرها.",
    path: routes.history,
});

// History & legends (التاريخ والأساطير): the structure is ready, but no
// legend, record or date is invented here. Stories appear only from
// verified client content; until then the page points to the live
// competitions, clubs and news that carry the game's present.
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
            <h1 className="font-display text-4xl sm:text-5xl">التاريخ والأساطير</h1>
            <p className="mt-2 max-w-3xl leading-8 text-ink-muted">
                قصص كرة السلة المصرية وأساطيرها، تُنشر هنا موثقة من مصادرها فقط.
            </p>

            <EmptyState
                className="mt-10"
                title="قصص الأساطير في الطريق"
                description="نجهّز هذا القسم بمحتوى موثق، ولن ننشر أي قصة أو رقم قبل التأكد من مصدره. حتى ذلك الحين، تابع حاضر اللعبة من الأقسام التالية."
            />

            <div className="mt-8 grid gap-4 md:grid-cols-3">
                {gateways.map((gateway) => (
                    <Card key={gateway.href} variant="solid" className="flex flex-col p-6">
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
