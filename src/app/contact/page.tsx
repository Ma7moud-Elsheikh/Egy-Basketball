import type { Metadata } from "next";
import courtBanner from "@/assets/images/banner-court.webp";
import { JsonLd } from "@/components/seo/json-ld";
import { Card } from "@/components/ui/card";
import { contactIcons } from "@/components/ui/contact-icons";
import { ChatIcon } from "@/components/ui/icons";
import { PageBanner } from "@/components/ui/page-banner";
import { SectionHeading } from "@/components/ui/section-heading";
import { socialIcons, WhatsAppIcon } from "@/components/ui/social-icons";
import { EmptyState } from "@/components/ui/states";
import { siteConfig } from "@/config/site";
import { getContactMethods } from "@/lib/contact";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";
import { breadcrumbJsonLd } from "@/lib/structured-data";

export const metadata: Metadata = buildMetadata({
    title: "تواصل معنا",
    description: "تواصل مع فريق Egy Basketball لتصحيح معلومة أو اقتراح تحسين أو الإبلاغ عن مشكلة.",
    path: routes.contact,
});

const socialLabels = {
    facebook: "فيسبوك",
    x: "إكس",
    instagram: "إنستغرام",
    youtube: "يوتيوب",
    whatsapp: "قناة واتساب",
} as const;

// Official brand colours: Gmail red for email, phone green for calls.
function EmailIcon({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" fill="#EA4335" aria-hidden="true" className={className}>
            <path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z" />
        </svg>
    );
}

function PhoneIcon({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" fill="#34A853" aria-hidden="true" className={className}>
            <path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.4 21 3 13.6 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z" />
        </svg>
    );
}

const helpTopics = [
    { title: "تصحيح معلومة", description: "وجدت خطأً في نتيجة أو موعد أو اسم؟ أخبرنا لنصحّحه." },
    {
        title: "بيانات لاعب",
        description: "يمكن للاعب أو لولي أمره أو للنادي طلب تصحيح بيانات لاعب أو إخفائها.",
    },
    { title: "اقتراح أو ملاحظة", description: "أفكارك تساعدنا على تحسين المنصة." },
    { title: "مشكلة تقنية", description: "الصفحة لا تعمل كما ينبغي؟ صِف لنا المشكلة والجهاز الذي تستخدمه." },
];

export default function ContactPage() {
    const methods = getContactMethods();

    return (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
            <JsonLd
                data={[
                    breadcrumbJsonLd([
                        { name: "الرئيسية", path: routes.home },
                        { name: "تواصل معنا", path: routes.contact },
                    ]),
                ]}
            />

            <PageBanner
                image={courtBanner}
                title="تواصل معنا"
                description="لتصحيح معلومة، أو اقتراح، أو الإبلاغ عن مشكلة."
            />

            <section aria-labelledby="contact-methods" className="mt-10">
                <SectionHeading id="contact-methods" title="وسائل التواصل" />

                {methods.length > 0 ? (
                    <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {methods.map((method) => {
                            const Icon = contactIcons[method.id];
                            const isExternal = method.id === "whatsapp";

                            return (
                                <li key={method.id}>
                                    <a
                                        href={method.href}
                                        {...(isExternal
                                            ? { target: "_blank", rel: "noopener noreferrer" }
                                            : {})}
                                        className="surface-solid rounded-card flex min-h-20 items-center gap-4 p-5 transition-colors hover:bg-navy-700"
                                    >
                                        <span
                                            aria-hidden="true"
                                            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/10"
                                        >
                                            {method.id === "whatsapp" ? (
                                                <WhatsAppIcon className="size-6" />
                                            ) : method.id === "email" ? (
                                                <EmailIcon className="size-6" />
                                            ) : method.id === "phone" ? (
                                                <PhoneIcon className="size-6" />
                                            ) : (
                                                <Icon className="size-6 text-brand" />
                                            )}
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block text-sm text-ink-muted">
                                                {method.label}
                                            </span>
                                            <span
                                                dir="ltr"
                                                className="block whitespace-nowrap text-right text-sm font-bold tracking-tight sm:text-base"
                                            >
                                                {method.value}
                                            </span>
                                            {isExternal ? (
                                                <span className="sr-only"> (يفتح في تبويب جديد)</span>
                                            ) : null}
                                        </span>
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <EmptyState
                        className="mt-4"
                        icon={<ChatIcon className="size-7" />}
                        title="لا توجد وسيلة تواصل منشورة حالياً"
                        description="بيانات التواصل الرسمية لم تُسلَّم بعد، لذلك لا نعرض هنا أي بريد أو رقم غير مؤكد. ستظهر وسائل التواصل في هذه الصفحة فور اعتمادها، وحتى ذلك الحين يمكنك متابعة آخر التحديثات من الموقع."
                    />
                )}
            </section>

            {siteConfig.socialLinks.length > 0 ? (
                <section aria-labelledby="contact-social" className="mt-12">
                    <SectionHeading id="contact-social" title="تابعنا" />
                    <ul className="mt-4 flex flex-wrap gap-3">
                        {siteConfig.socialLinks.map((link) => (
                            <li key={link.platform}>
                                <a
                                    href={link.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-11 items-center gap-2.5 rounded-chip bg-white/10 px-5 font-medium transition-colors hover:bg-white/15"
                                >
                                    {(() => {
                                        const Icon = socialIcons[link.platform];
                                        return <Icon className="size-5 shrink-0" />;
                                    })()}
                                    {socialLabels[link.platform]}
                                    <span className="sr-only"> (يفتح في تبويب جديد)</span>
                                </a>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            <section aria-labelledby="contact-help" className="mt-12">
                <SectionHeading
                    id="contact-help"
                    title={methods.length > 0 ? "كيف يمكننا مساعدتك؟" : "موضوعات سنستقبلها عند فتح التواصل"}
                />
                <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                    {helpTopics.map((topic) => (
                        <li key={topic.title}>
                            <Card variant="solid" className="h-full p-5">
                                <h3 className="font-bold">{topic.title}</h3>
                                <p className="mt-2 text-sm leading-7 text-ink-soft">{topic.description}</p>
                            </Card>
                        </li>
                    ))}
                </ul>
                <p className="mt-6 max-w-3xl leading-8 text-ink-soft">
                    عند التواصل، اذكر رابط الصفحة المعنية وما تريد تعديله أو الإبلاغ عنه، وبذلك نصل إلى
                    الحل أسرع. ولا حاجة لإرسال أي بيانات شخصية غير ضرورية.
                </p>
            </section>
        </main>
    );
}
