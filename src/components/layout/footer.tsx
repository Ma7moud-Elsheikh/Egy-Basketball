import Link from "next/link";
import { Button } from "@/components/ui/button";
import { contactIcons } from "@/components/ui/contact-icons";
import {
    filterAboutNav,
    filterNavByAvailability,
    footerNav,
    legalNav,
    type NavItem,
} from "@/config/navigation";
import { siteConfig } from "@/config/site";
import { getContactMethods } from "@/lib/contact";
import { getDataAvailability } from "@/lib/data";
import { routes } from "@/lib/routes";
import { Logo } from "./logo";
import { SearchField } from "./search-field";

const socialLabels = {
    facebook: "فيسبوك",
    x: "إكس",
    instagram: "إنستغرام",
    youtube: "يوتيوب",
} as const;

const linkClasses =
    "inline-flex min-h-9 items-center text-sm text-ink-soft transition-colors hover:text-brand";

function LinkColumn({ title, links, twoColumns = false }: { title: string; links: readonly NavItem[]; twoColumns?: boolean }) {
    return (
        <nav aria-label={title}>
            <h2 className="text-sm font-bold text-ink">{title}</h2>
            <ul
                className={`mt-3 ${
                    twoColumns ? "grid grid-cols-2 gap-x-6" : "flex flex-col"
                }`}
            >
                {links.map((item) => (
                    <li key={item.href}>
                        <Link href={item.href} className={linkClasses}>
                            {item.label}
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

export function Footer() {
    const contactMethods = getContactMethods();
    const browseNav = filterNavByAvailability(footerNav, getDataAvailability());

    return (
        <footer className="mt-16 border-t border-white/10 bg-navy-950/85">
            {/* Thin orange line at the top of the footer */}
            <div
                aria-hidden="true"
                className="h-px bg-[linear-gradient(to_right,transparent,rgba(242,106,27,0.7),transparent)]"
            />

            <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-8">
                {/* Brand, slogan and search */}
                <div className="lg:col-span-4">
                    <Logo showTagline />
                    <p className="font-display mt-6 text-xl">{siteConfig.footerSlogan}</p>
                    <span className="mt-2 block h-1 w-24 rounded-full bg-brand" aria-hidden="true" />
                    <SearchField id="footer-search" className="mt-6 max-w-sm" />
                </div>

                <div className="grid grid-cols-2 gap-x-8 gap-y-10 lg:col-span-8 lg:grid-cols-8">
                    <div className="lg:col-span-3">
                        <LinkColumn title="تصفّح" links={browseNav} twoColumns />
                    </div>

                    <div className="lg:col-span-2">
                        <LinkColumn title="المنصة" links={filterAboutNav(contactMethods.length > 0)} />
                    </div>

                    {/* Contact: real values appear here once they are set in src/config/site.ts */}
                    <div className="col-span-2 lg:col-span-3">
                        <h2 className="text-sm font-bold text-ink">تواصل معنا</h2>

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
                                                    ? { target: "_blank", rel: "noopener noreferrer" }
                                                    : {})}
                                                className={`${linkClasses} gap-2`}
                                            >
                                                <Icon className="size-5 shrink-0 text-brand" />
                                                <span className="sr-only">{method.label}: </span>
                                                <span dir="ltr">{method.value}</span>
                                                {isExternal ? (
                                                    <span className="sr-only"> (يفتح في تبويب جديد)</span>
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

                        {contactMethods.length > 0 ? (
                            <Button href={routes.contact} variant="secondary" className="mt-4">
                                صفحة التواصل
                            </Button>
                        ) : null}

                        {siteConfig.socialLinks.length > 0 ? (
                            <ul className="mt-5 flex flex-wrap gap-x-5">
                                {siteConfig.socialLinks.map((link) => (
                                    <li key={link.platform}>
                                        <a
                                            href={link.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={linkClasses}
                                        >
                                            {socialLabels[link.platform]}
                                            <span className="sr-only"> (يفتح في تبويب جديد)</span>
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                    </div>
                </div>
            </div>

            <div className="border-t border-white/10">
                <div className="mx-auto flex max-w-7xl flex-col items-center gap-3 px-4 py-5 text-sm text-ink-muted sm:px-6 lg:flex-row lg:justify-between lg:px-8">
                    <p>
                        <span dir="ltr" lang="en">
                            © {siteConfig.copyrightYear} {siteConfig.name}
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
                            className="font-medium text-ink underline-offset-4 transition-colors hover:text-brand hover:underline"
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
