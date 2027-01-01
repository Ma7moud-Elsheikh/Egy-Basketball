import type { Metadata } from "next";
import { Suspense } from "react";
import { artworkForSeed, EntityArtwork } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { Card } from "@/components/ui/card";
import { serviceBannerKey } from "@/lib/banner-slots";
import { routes } from "@/lib/routes";
import { getPublicBannerOverrides } from "@/lib/server/content";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "تعلّم كرة السلة",
    description: "أساسيات كرة السلة ومهاراتها وقوانينها والسلامة أثناء اللعب، للمبتدئين والعائدين إلى الملعب.",
    path: routes.learn,
});

// Learn (تعلّم كرة السلة): evergreen basics written for beginners. No
// invented records or names — general, well-known fundamentals only, ready
// to grow with the client's own articles when they arrive.
const topics = [
    {
        title: "الأساسيات",
        points: [
            "التنطيط: ادفع الكرة بأطراف أصابعك لا براحة يدك، وحافظ على رأسك مرفوعة لترى الملعب.",
            "التمرير: التمريرة الصدرية أسرع الطرق لنقل الكرة، والمرتدة تنفع لتجاوز المدافع.",
            "التسديد: وازِن جسمك، اثنِ ركبتيك، وادفع الكرة بحركة سلسة تنتهي بمعصمك نحو السلة.",
            "الوقفة الدفاعية: ركب مثنية ووزن موزع، وتحرك جانبيًا من غير تقاطع قدميك.",
        ],
    },
    {
        title: "المهارات",
        points: [
            "ابدأ بيدك الأضعف في التدريب حتى لا تصبح نقطة ضعف معروفة للمدافعين.",
            "غيّر سرعتك واتجاهك عند المراوغة؛ التوقف المفاجئ والانطلاق يربكان أي مدافع.",
            "تدرّب على التسديد من أماكن مختلفة حول السلة، لا من مكانك المفضل فقط.",
            "اللعب الجماعي: تحرك من غير كرة لفتح مساحات، فأغلب الفرص تأتي من الحركة لا من المراوغة.",
        ],
    },
    {
        title: "القوانين باختصار",
        points: [
            "لا يجوز المشي بالكرة من غير تنطيط، ولا التنطيط بكلتا اليدين في الوقت نفسه.",
            "بعد إمساك الكرة والتوقف عن التنطيط لا يجوز التنطيط مرة أخرى.",
            "الاحتكاك الجسدي المفرط مع المنافس يُحتسب خطأً شخصيًا.",
            "لكل فريق وقت محدد لإنهاء الهجمة والتسديد نحو السلة، فلا تحتفظ بالكرة طويلًا.",
        ],
    },
    {
        title: "السلامة والإصابات",
        points: [
            "سخّن جسمك وأطِل عضلاتك قبل اللعب، خصوصًا الكاحلين والركبتين.",
            "العب بحذاء مناسب لكرة السلة يثبّت الكاحل ويمتص الصدمات.",
            "اشرب الماء قبل اللعب وأثناءه، وتوقف فورًا عند أي ألم حاد.",
            "العائد بعد انقطاع طويل: ابدأ تدريجيًا في الشدة والمدة حتى يستعيد جسمك لياقته.",
        ],
    },
] as const;

async function LearnPageContent() {
    // Dashboard banner override for the «تعلّم كرة السلة» service slot,
    // the same image its home card shows; built-in artwork otherwise.
    const bannerOverrides = await getPublicBannerOverrides();
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={bannerOverrides[serviceBannerKey("تعلّم كرة السلة")] ?? artworkForSeed("learn")}
                title="تعلّم كرة السلة"
                description="أساسيات ومهارات وقوانين وسلامة، للمبتدئين وللعائدين إلى الملعب بعد انقطاع."
            />

            <div className="mt-8 grid gap-4 md:grid-cols-2">
                {topics.map((topic) => (
                    <Card key={topic.title} variant="solid" className="p-6">
                        <EntityArtwork seed={topic.title} label={topic.title} className="mb-4 h-28 w-full" sizes="(min-width: 768px) 600px, 100vw" />
                        <h2 className="font-display text-2xl">{topic.title}</h2>
                        <ul className="mt-4 flex flex-col gap-3 leading-8 text-ink-soft">
                            {topic.points.map((point) => (
                                <li key={point} className="flex gap-2">
                                    <span aria-hidden="true" className="mt-3 size-1.5 shrink-0 rounded-full bg-brand" />
                                    <span>{point}</span>
                                </li>
                            ))}
                        </ul>
                    </Card>
                ))}
            </div>
        </main>
    );
}

export default function LearnPage() {
    return (
        <Suspense fallback={<main className="mx-auto max-w-7xl px-4 py-8" />}>
            <LearnPageContent />
        </Suspense>
    );
}
