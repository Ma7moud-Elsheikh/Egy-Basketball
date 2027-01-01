import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { contactIcons } from "@/components/ui/contact-icons";
import { socialIcons, WhatsAppIcon } from "@/components/ui/social-icons";
import {
    filterAboutNav,
    filterNavByAvailability,
    footerNav,
    legalNav,
    servicesNav,
    type NavItem,
} from "@/config/navigation";
import { siteConfig } from "@/config/site";
import { getContactMethods } from "@/lib/contact";
import { getDataAvailability } from "@/lib/data";
import { copyrightYearLabel, getCairoYear } from "@/lib/cairo-time";
import { routes } from "@/lib/routes";
import { getNow } from "@/lib/time";
import { Logo } from "./logo";
import { SearchField } from "./search-field";

const socialLabels = {
    facebook: "فيسبوك",
    x: "إكس",
    instagram: "إنستغرام",
    youtube: "يوتيوب",
    whatsapp: "قناة واتساب",
} as const;

const linkClasses =
    "inline-flex min-h-11 items-center text-sm text-ink-soft transition-all hover:-translate-x-0.5 hover:text-brand";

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

function LinkColumn({
    title,
    links,
    nowrap = false,
}: {
    title: string;
    links: readonly NavItem[];
    /** Keep every link on one line (services: long labels, narrow column). */
    nowrap?: boolean;
}) {
    return (
        <nav aria-label={title}>
            <h2 className="text-sm font-bold text-ink">
                <span className="border-b-2 border-brand pb-1">{title}</span>
            </h2>
            <ul className="mt-3 flex flex-col">
                {links.map((item) => (
                    <li key={item.href}>
                        <Link
                            href={item.href}
                            className={
                                nowrap
                                    ? `${linkClasses} whitespace-nowrap text-[13px] sm:text-sm`
                                    : linkClasses
                            }
                        >
                            {item.label}
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

/** Current Cairo year for the copyright line; request-time, hence Suspense. */
async function CopyrightYear() {
    const currentYear = getCairoYear(await getNow());
    return <>{copyrightYearLabel(siteConfig.copyrightStartYear, currentYear)}</>;
}

export async function Footer() {
    const contactMethods = getContactMethods();
    const browseNav = filterNavByAvailability(footerNav, await getDataAvailability());

    return (
        <footer className="mt-16 border-t border-white/10 bg-navy-950/85">
            {/* Thin orange line at the top of the footer */}
            <div
                aria-hidden="true"
                className="h-px bg-[linear-gradient(to_right,transparent,rgba(242,106,27,0.7),transparent)]"
            />

            <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-8">
                {/* Brand, slogan and search */}
                <div className="lg:col-span-3">
                    <Logo showTagline />
                    <p className="font-display mt-6 text-xl">{siteConfig.footerSlogan}</p>
                    <span
                        className="mt-2 block h-1 w-24 rounded-full bg-brand"
                        aria-hidden="true"
                    />
                    <SearchField id="footer-search" className="mt-6 max-w-sm" />
                    {siteConfig.socialLinks.length > 0 ? (
                        <ul className="mt-6 flex gap-3">
                            {siteConfig.socialLinks.map((link) => {
                                const Icon = socialIcons[link.platform];
                                return (
                                    <li key={link.platform}>
                                        <a
                                            href={link.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            aria-label={socialLabels[link.platform]}
                                            title={socialLabels[link.platform]}
                                            className="flex size-11 items-center justify-center rounded-full border border-white/10 bg-white/5 transition-all hover:-translate-y-0.5 hover:border-brand/60 hover:bg-brand/15"
                                        >
                                            <Icon className="size-5" />
                                        </a>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : null}
                </div>

                <div className="grid grid-cols-2 gap-x-8 gap-y-10 lg:col-span-9 lg:grid-cols-9">
                    <div className="lg:col-span-2">
                        <LinkColumn title="تصفّح" links={browseNav} />
                    </div>

                    <div className="lg:col-span-2">
                        <LinkColumn title="المنصة" links={filterAboutNav(true)} />
                    </div>

                    <div className="lg:col-span-3">
                        <LinkColumn title="خدمات وتسجيل" links={servicesNav} nowrap />
                    </div>

                    {/* Contact: real values appear here once they are set in src/config/site.ts */}
                    <div className="col-span-2 lg:col-span-2">
                        <h2 className="text-sm font-bold text-ink">
                            <span className="border-b-2 border-brand pb-1">تواصل معنا</span>
                        </h2>

                        {contactMethods.length > 0 ? (
                            <ul className="mt-3 flex flex-col">
                                {contactMethods.map((method) => {
                                    const Icon = contactIcons[method.id];
                                    const isExternal = method.id === "whatsapp";

                                    return (
                                        <li key={method.id}>
                                            <a
                                                href={method.href}
                                                {...(isExternal
                                                    ? {
                                                          target: "_blank",
                                                          rel: "noopener noreferrer",
                                                      }
                                                    : {})}
                                                className={`${linkClasses} gap-2`}
                                            >
                                                {method.id === "whatsapp" ? (
                                                    <WhatsAppIcon className="size-5 shrink-0" />
                                                ) : method.id === "email" ? (
                                                    <EmailIcon className="size-5 shrink-0" />
                                                ) : method.id === "phone" ? (
                                                    <PhoneIcon className="size-5 shrink-0" />
                                                ) : (
                                                    <Icon className="size-5 shrink-0 text-brand" />
                                                )}
                                                <span className="sr-only">{method.label}: </span>
                                                <span
                                                    dir="ltr"
                                                    className="whitespace-nowrap text-[13px]"
                                                >
                                                    {method.value}
                                                </span>
                                                {isExternal ? (
                                                    <span className="sr-only">
                                                        {" "}
                                                        (يفتح في تبويب جديد)
                                                    </span>
                                                ) : null}
                                            </a>
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : (
                            <p className="mt-3 text-sm leading-7 text-ink-soft">
                                لم تُنشر بيانات تواصل رسمية بعد؛ ستظهر هنا فور اعتمادها.
                            </p>
                        )}

                        <Button href={routes.contact} variant="secondary" className="mt-4">
                            صفحة التواصل
                        </Button>
                    </div>
                </div>
            </div>

            <div className="border-t border-white/10">
                <div className="mx-auto flex max-w-7xl flex-col items-center gap-3 px-4 py-5 text-sm text-ink-muted sm:px-6 lg:flex-row lg:justify-between lg:px-8">
                    <p>
                        <span dir="ltr" lang="en">
                            ©{" "}
                            <Suspense fallback={siteConfig.copyrightStartYear}>
                                <CopyrightYear />
                            </Suspense>{" "}
                            {siteConfig.name}
                        </span>
                        . جميع الحقوق محفوظة
                    </p>

                    <nav aria-label="روابط قانونية">
                        <ul className="flex flex-wrap justify-center gap-x-6">
                            {legalNav.map((item) => (
                                <li key={item.href}>
                                    <Link href={item.href} className={linkClasses}>
                                        {item.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </nav>

                    <p dir="ltr" lang="en">
                        {siteConfig.credit.label}{" "}
                        <a
                            href={siteConfig.credit.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-brand underline-offset-4 transition-colors hover:text-brand hover:underline"
                        >
                            {siteConfig.credit.name}
                            <span lang="ar" className="sr-only">
                                {" "}
                                (يفتح في تبويب جديد)
                            </span>
                        </a>
                    </p>
                </div>
            </div>
        </footer>
    );
}
