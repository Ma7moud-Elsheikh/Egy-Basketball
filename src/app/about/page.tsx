import type { Metadata } from "next";
import Link from "next/link";
import type { ComponentType } from "react";
import arenaBanner from "@/assets/images/banner-arena.webp";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
    CalendarIcon,
    NewspaperIcon,
    PinIcon,
    SearchIcon,
    ShieldIcon,
    TrophyIcon,
    UsersIcon,
} from "@/components/ui/icons";
import { PageBanner } from "@/components/ui/page-banner";
import { SectionHeading } from "@/components/ui/section-heading";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";
import { breadcrumbJsonLd } from "@/lib/structured-data";

export const metadata: Metadata = buildMetadata({
    title: "من نحن",
    description:
        "Egy Basketball منصة عربية تجمع أخبار كرة السلة المصرية في مكان واحد: المباريات والنتائج والترتيب والفرق والأندية والملاعب.",
    path: routes.about,
});

type Offer = {
    title: string;
    description: string;
    href: string;
    Icon: ComponentType<{ className?: string }>;
};

const offers: readonly Offer[] = [
    {
        title: "المباريات والنتائج",
        description: "جداول المباريات القادمة، ونتائج المباريات المنتهية، ومواعيدها وملاعبها.",
        href: routes.matches,
        Icon: CalendarIcon,
    },
    {
        title: "البطولات والترتيب",
        description: "كل بطولة بمواسمها ومراحلها ومجموعاتها وجدول الترتيب.",
        href: routes.competitions,
        Icon: TrophyIcon,
    },
    {
        title: "الفرق والأندية",
        description: "صفحة لكل فريق بمبارياته وبطولاته، وصفحات للأندية وفرقها.",
        href: routes.teams,
        Icon: UsersIcon,
    },
    {
        title: "الملاعب",
        description: "أسماء الملاعب والمباريات التي تُلعب فيها، وموقع الملعب على الخريطة عند توفّره.",
        href: routes.venues,
        Icon: PinIcon,
    },
    {
        title: "الأخبار",
        description: "آخر أخبار كرة السلة المصرية، مصنّفة وسهلة التصفح.",
        href: routes.news,
        Icon: NewspaperIcon,
    },
    {
        title: "بحث سريع",
        description: "ابحث عن أي نادٍ أو فريق أو لاعب أو مدرب أو بطولة أو ملعب أو مباراة أو خبر من مكان واحد.",
        href: routes.search,
        Icon: SearchIcon,
    },
];

const principles = [
    {
        title: "دقة وتحديث",
        description: "نسعى لأن تكون البيانات دقيقة ومحدّثة، ونصحّح أي خطأ يصلنا أو نكتشفه.",
    },
    {
        title: "حماية خصوصية اللاعبين",
        description:
            "كثير من اللاعبين تحت 18 سنة، لذلك لا تعرض صفحات الإحصائيات إلا الاسم ورقم القميص وأرقام الأداء، ولا ننشر صوراً ولا بيانات تواصل.",
    },
    {
        title: "سهولة الوصول",
        description: "موقع عربي بالكامل يعمل بسلاسة على الهاتف والتابلت والكمبيوتر، ومن غير حساب.",
    },
];

export default function AboutPage() {
    return (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
            <JsonLd
                data={[
                    breadcrumbJsonLd([
                        { name: "الرئيسية", path: routes.home },
                        { name: "من نحن", path: routes.about },
                    ]),
                ]}
            />

            <PageBanner
                image={arenaBanner}
                title="من نحن"
                description="منصة عربية تجمع كرة السلة المصرية في مكان واحد."
            />

            <section aria-labelledby="about-platform" className="mt-10">
                <SectionHeading id="about-platform" title="عن المنصة" />
                <div className="mt-4 flex max-w-3xl flex-col gap-4 leading-8 text-ink-soft">
                    <p>
                        <span lang="en">Egy Basketball</span> منصة تهدف إلى جمع معلومات كرة السلة في مصر في
                        مكان واحد منظّم وسهل، حتى يجد الجمهور واللاعبون والأندية والمدربون ما
                        يحتاجونه من غير البحث في مصادر متفرقة.
                    </p>
                    <p>
                        نعرض جداول المباريات ونتائجها، ونوضّح ترتيب الفرق في البطولات، ونعرّف
                        بالفرق والأندية والملاعب والأخبار.
                    </p>
                    <p>
                        تغطي المنصة بطولات ومناطق وفئات عمرية متعددة في كرة السلة المصرية،
                        وبياناتها تُستكمل وتُحدَّث تدريجياً؛ فبعض الأقسام، مثل قوائم اللاعبين
                        والمدربين ومواقع الملاعب على الخريطة، ما تزال قيد التجهيز ولم تُعرض
                        كاملة بعد.
                    </p>
                </div>
            </section>

            <section aria-labelledby="about-offers" className="mt-12">
                <SectionHeading id="about-offers" title="ماذا نقدّم؟" />
                <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {offers.map(({ title, description, href, Icon }) => (
                        <li key={href}>
                            <Link
                                href={href}
                                className="surface-solid rounded-card flex h-full flex-col gap-3 p-5 transition-colors hover:bg-navy-700"
                            >
                                <span
                                    aria-hidden="true"
                                    className="flex size-11 items-center justify-center rounded-full bg-brand/15 text-brand"
                                >
                                    <Icon className="size-6" />
                                </span>
                                <span className="font-bold">{title}</span>
                                <span className="text-sm leading-7 text-ink-soft">{description}</span>
                            </Link>
                        </li>
                    ))}
                </ul>
            </section>

            <section aria-labelledby="about-principles" className="mt-12">
                <SectionHeading id="about-principles" title="مبادئنا" />
                <ul className="mt-4 grid gap-4 md:grid-cols-3">
                    {principles.map((item) => (
                        <li key={item.title}>
                            <Card variant="solid" className="h-full p-5">
                                <span
                                    aria-hidden="true"
                                    className="flex size-11 items-center justify-center rounded-full bg-amber/15 text-amber"
                                >
                                    <ShieldIcon className="size-6" />
                                </span>
                                <h3 className="mt-3 font-bold">{item.title}</h3>
                                <p className="mt-2 text-sm leading-7 text-ink-soft">{item.description}</p>
                            </Card>
                        </li>
                    ))}
                </ul>
            </section>

            <Card className="mt-12 flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="text-lg font-bold">عندك ملاحظة أو تصحيح؟</p>
                    <p className="mt-1 text-ink-soft">يسعدنا سماعك، ونراجع كل رسالة.</p>
                </div>
                <Button href={routes.contact}>تواصل معنا</Button>
            </Card>
        </main>
    );
}
