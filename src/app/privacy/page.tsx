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
    title: "سياسة الخصوصية",
    description: "كيف تتعامل منصة Egy Basketball مع بياناتك، وما الذي نعرضه عن اللاعبين، وكيف تطلب التصحيح أو الإخفاء.",
    path: routes.privacy,
});

// FIRST DRAFT: the client must review it, and a legal advisor must review it before launch.
// Keep every statement true to what the site really does today.
const sections: readonly LegalSection[] = [
    {
        title: "مقدمة",
        paragraphs: [
            "تحترم منصة Egy Basketball خصوصية زوّارها. توضّح هذه السياسة ما الذي نجمعه من بيانات عند استخدامك للموقع، وكيف نتعامل معه، وما هي حقوقك.",
        ],
    },
    {
        title: "البيانات التي نجمعها",
        paragraphs: [
            "في وضعه الحالي لا يطلب الموقع إنشاء حساب ولا يحتوي على نماذج لإدخال بيانات شخصية، ولذلك لا نجمع منك اسمك أو بريدك الإلكتروني أو رقم هاتفك.",
        ],
        items: [
            "مثل أي موقع، يستقبل مزوّد الاستضافة بيانات تقنية قياسية أثناء الزيارة (مثل عنوان IP ونوع المتصفح والصفحة المطلوبة) لأغراض تشغيل الموقع وحمايته.",
            "إذا راسلتنا عبر وسائل التواصل المعلنة، فنستخدم بياناتك فقط للرد على رسالتك.",
        ],
    },
    {
        title: "ملفات تعريف الارتباط (Cookies)",
        paragraphs: [
            "لا يستخدم الموقع حالياً ملفات تعريف ارتباط تحليلية أو إعلانية. وإذا أضفنا أدوات تحليل مستقبلاً، فسنحدّث هذه السياسة ونوضّح ذلك.",
        ],
    },
    {
        title: "خدمات الأطراف الثالثة",
        items: [
            "الاستضافة: يُقدَّم الموقع عبر مزوّد استضافة خارجي.",
            "الخرائط: عند فتح صفحة تعرض خريطة، يتصل متصفحك بخوادم OpenStreetMap لتحميل صور الخريطة، وقد يستقبل هذا الطرف عنوان IP الخاص بك وفق سياسته.",
            "الخطوط: تُحمَّل خطوط الموقع من الموقع نفسه.",
            "الروابط الخارجية: قد نعرض روابط لمواقع أخرى (مثل مصادر الأخبار)، ولا نتحكم في سياسات الخصوصية الخاصة بها.",
        ],
    },
    {
        title: "بيانات اللاعبين والمدربين",
        paragraphs: [
            "قد يحتوي الموقع على أسماء لاعبين، ومنهم قاصرون. نعرض عن اللاعب الاسم ورقم القميص والمركز فقط، ولا ننشر صوراً ولا تواريخ ميلاد ولا بيانات تواصل. ونعرض عن المدرب الاسم والدور والفريق.",
            "يمكن لأي لاعب أو لولي أمره أو للنادي طلب تصحيح بياناته أو إخفائها عبر صفحة تواصل معنا، وسننظر في الطلب في أقرب وقت.",
        ],
    },
    {
        title: "حقوقك",
        items: [
            "طلب تصحيح أي معلومة غير دقيقة تخصك.",
            "طلب إخفاء بيانات لاعب أو حذفها من الموقع.",
            "الاستفسار عن أي نقطة في هذه السياسة.",
        ],
    },
    {
        title: "أمان البيانات",
        paragraphs: [
            "نتخذ إجراءات معقولة لحماية الموقع وبياناته. ومع ذلك لا توجد وسيلة نقل أو تخزين إلكتروني آمنة بشكل كامل.",
        ],
    },
    {
        title: "التعديلات على هذه السياسة",
        paragraphs: [
            "قد نحدّث هذه السياسة من وقت لآخر، وسنعرض تاريخ آخر تحديث في أعلى الصفحة. استمرارك في استخدام الموقع بعد التحديث يعني موافقتك عليه.",
        ],
    },
    {
        title: "التواصل",
        paragraphs: ["لأي استفسار عن الخصوصية أو لتقديم طلب، تواصل معنا من صفحة تواصل معنا."],
    },
];

export default function PrivacyPage() {
    return (
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
            <JsonLd
                data={[
                    breadcrumbJsonLd([
                        { name: "الرئيسية", path: routes.home },
                        { name: "سياسة الخصوصية", path: routes.privacy },
                    ]),
                ]}
            />

            <h1 className="font-display text-4xl sm:text-5xl">سياسة الخصوصية</h1>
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
