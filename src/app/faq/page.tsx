import type { Metadata } from "next";
import arenaBanner from "@/assets/images/banner-arena.webp";
import { FaqList } from "@/components/faq/faq-list";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageBanner } from "@/components/ui/page-banner";
import { faqItems } from "@/content/faq";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";
import { breadcrumbJsonLd, type JsonLdObject } from "@/lib/structured-data";

export const metadata: Metadata = buildMetadata({
    title: "الأسئلة الشائعة",
    description: "إجابات عن أكثر الأسئلة شيوعاً حول منصة Egy Basketball: البطولات والنتائج والترتيب وبيانات اللاعبين.",
    path: routes.faq,
});

// Structured data for search engines: the same questions and answers shown on the page.
const faqSchema: JsonLdObject = {
    "@type": "FAQPage",
    mainEntity: faqItems.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
};

export default function FaqPage() {
    return (
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
            <JsonLd
                data={[
                    faqSchema,
                    breadcrumbJsonLd([
                        { name: "الرئيسية", path: routes.home },
                        { name: "الأسئلة الشائعة", path: routes.faq },
                    ]),
                ]}
            />

            <PageBanner
                image={arenaBanner}
                title="الأسئلة الشائعة"
                description="إجابات سريعة عن أكثر ما يسأل عنه زوّار المنصة."
            />

            <div className="mt-10">
                <FaqList items={faqItems} />
            </div>

            <Card className="mt-10 flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="text-lg font-bold">لم تجد إجابة سؤالك؟</p>
                    <p className="mt-1 text-ink-soft">تواصل معنا وسنرد عليك.</p>
                </div>
                <Button href={routes.contact}>تواصل معنا</Button>
            </Card>
        </main>
    );
}
