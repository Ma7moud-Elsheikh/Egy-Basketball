import type { Metadata } from "next";
import { LegalDocument, type LegalSection } from "@/components/legal/legal-document";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { siteConfig } from "@/config/site";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";
import { breadcrumbJsonLd } from "@/lib/structured-data";

export const metadata: Metadata = buildMetadata({
    title: "الشروط والأحكام",
    description: "شروط استخدام موقع Egy Basketball: الاستخدام المقبول، ودقة المعلومات، والملكية الفكرية.",
    path: routes.terms,
});

// FIRST DRAFT: the client must review it, and a legal advisor must review it before launch.
const sections: readonly LegalSection[] = [
    {
        title: "القبول",
        paragraphs: [
            "باستخدامك موقع Egy Basketball فإنك توافق على هذه الشروط. إذا لم توافق عليها فنرجو عدم استخدام الموقع.",
        ],
    },
    {
        title: "وصف الخدمة",
        paragraphs: [
            "الموقع منصة معلومات عن كرة السلة المصرية، تعرض المباريات والنتائج والترتيب والفرق واللاعبين والمدربين والملاعب والأخبار. وقد نغيّر الموقع أو نضيف إليه أو نوقف جزءاً منه في أي وقت.",
        ],
    },
    {
        title: "دقة المعلومات",
        paragraphs: [
            "نسعى لأن تكون المعلومات دقيقة ومحدّثة، لكننا لا نضمن خلوها من الأخطاء أو التأخير. وقد تتأخر نتائج المباريات الجارية أو تتغير. إذا لاحظت خطأً فتواصل معنا لنصحّحه.",
        ],
    },
    {
        title: "الاستخدام المقبول",
        paragraphs: ["يُسمح باستخدام الموقع للاطلاع على المعلومات لأغراض شخصية. ويُمنع:"],
        items: [
            "محاولة تعطيل الموقع أو الإضرار به أو بالوصول غير المصرّح إليه.",
            "استخدام أدوات آلية تُحمّل الموقع بطلبات مفرطة.",
            "نسخ محتوى الموقع أو إعادة نشره لأغراض تجارية دون إذن مسبق.",
            "أي استخدام مخالف للقانون.",
        ],
    },
    {
        title: "الملكية الفكرية",
        paragraphs: [
            "تصميم الموقع ومحتواه الأصلي محفوظ لأصحابه. أما أسماء الفرق والأندية والبطولات وشعاراتها وعلاماتها فهي ملك لأصحابها، وتُعرض للتعريف فقط.",
        ],
    },
    {
        title: "الروابط الخارجية",
        paragraphs: [
            "قد يحتوي الموقع على روابط لمواقع أخرى. لا نتحكم في محتواها ولا نتحمل مسؤولية سياساتها أو ما تنشره.",
        ],
    },
    {
        title: "حدود المسؤولية",
        paragraphs: [
            "يُقدَّم الموقع كما هو. ولا تتحمل المنصة مسؤولية أي خسارة أو ضرر ينتج عن الاعتماد على المعلومات المعروضة أو عن عدم توفر الموقع مؤقتاً.",
        ],
    },
    {
        title: "تعديل الشروط",
        paragraphs: [
            "قد نعدّل هذه الشروط من وقت لآخر، وسنعرض تاريخ آخر تحديث في أعلى الصفحة. استمرارك في استخدام الموقع بعد التعديل يعني موافقتك عليه.",
        ],
    },
    {
        title: "القانون المطبّق",
        paragraphs: ["تخضع هذه الشروط لقوانين جمهورية مصر العربية."],
    },
    {
        title: "التواصل",
        paragraphs: ["لأي استفسار عن هذه الشروط، تواصل معنا من صفحة تواصل معنا."],
    },
];

export default function TermsPage() {
    return (
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
            <JsonLd
                data={[
                    breadcrumbJsonLd([
                        { name: "الرئيسية", path: routes.home },
                        { name: "الشروط والأحكام", path: routes.terms },
                    ]),
                ]}
            />

            <h1 className="font-display text-4xl sm:text-5xl">الشروط والأحكام</h1>
            <p className="mt-3 text-ink-muted">آخر تحديث: {siteConfig.legal.lastUpdated}</p>

            <Card variant="solid" className="mt-8 p-6 sm:p-8">
                <LegalDocument sections={sections} />
            </Card>

            <div className="mt-8">
                <Button href={routes.contact} variant="secondary">
                    تواصل معنا
                </Button>
            </div>
        </main>
    );
}
