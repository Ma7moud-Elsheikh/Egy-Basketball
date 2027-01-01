"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useRef, useState, type ReactNode } from "react";
import logoImage from "@/assets/brand/logo.png";
import { Button } from "@/components/ui/button";
import {
    BasketballIcon,
    CalendarIcon,
    CloseIcon,
    MenuIcon,
    NewspaperIcon,
    PinIcon,
    ShareIcon,
    ShieldIcon,
    StarIcon,
    TrophyIcon,
    UsersIcon,
} from "@/components/ui/icons";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { activeNavHref } from "@/config/navigation";
import { siteConfig } from "@/config/site";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { useAdmin } from "./admin-provider";

// Dashboard chrome: RTL sidebar on desktop, top bar + menu on mobile.
// The mode badge is honest by design: it announces whether edits go to
// Neon Postgres or stay in this browser's local overlay.

const NAV_ITEMS = [
    { href: "/admin", label: "النظرة العامة", icon: BasketballIcon },
    { href: "/admin/matches", label: "المباريات", icon: CalendarIcon },
    { href: "/admin/competitions", label: "البطولات", icon: TrophyIcon },
    { href: "/admin/clubs", label: "الأندية والفرق", icon: ShieldIcon },
    { href: "/admin/venues", label: "الملاعب", icon: PinIcon },
    { href: "/admin/news", label: "الأخبار", icon: NewspaperIcon },
    { href: "/admin/registrations", label: "التسجيلات", icon: UsersIcon },
    { href: "/admin/tools", label: "التصويت والمشاركة", icon: ShareIcon },
    { href: "/admin/banners", label: "بانرات المناطق والخدمات", icon: StarIcon },
    { href: "/admin/stats", label: "الإحصائيات", icon: TrophyIcon },
] as const;

function ModeBadge() {
    const { mode } = useAdmin();
    if (mode === "database") {
        return (
            <div className="rounded-card border border-brand/40 bg-brand/10 px-4 py-3">
                <p className="font-bold text-brand">متصل بقاعدة البيانات</p>
                <p className="mt-1 text-sm text-ink-soft">
                    تعديلات الأندية والملاعب والبطولات والمباريات والأخبار والتسجيلات والإحصائيات والبانرات
                    وحضور الأسبوع بتتحفظ في قاعدة البيانات مباشرة وبتتنشر للزوار.
                </p>
            </div>
        );
    }
    if (mode === null) {
        // Loading: neutral wording only. The local-mode warning below
        // used to render during load too, telling the admin edits
        // were device-only seconds before flipping to «متصل بقاعدة
        // البيانات» — the opposite of the truth (2027-01-01 QA).
        return (
            <div className="rounded-card border border-white/10 bg-white/5 px-4 py-3" role="status">
                <p className="font-bold text-ink-soft">جارٍ الاتصال بالداشبورد...</p>
                <p className="mt-1 text-sm text-ink-soft">لحظة واحدة لحد ما وضع البيانات يتحدد.</p>
            </div>
        );
    }
    return (
        <div className="rounded-card border border-amber/40 bg-amber/10 px-4 py-3">
            <p className="font-bold text-amber">وضع محلي — قاعدة البيانات غير مهيأة</p>
            <p className="mt-1 text-sm text-ink-soft">
                التعديلات بتتحفظ على هذا الجهاز فقط للمعاينة، ومش بتتنشر على الموقع العام ولا بتروح
                أي قاعدة بيانات.
            </p>
        </div>
    );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
    const pathname = usePathname() ?? "/admin";
    // Exactly one section is highlighted (longest match wins), so two
    // sidebar items can never look active at the same time.
    const activeHref = activeNavHref(pathname, NAV_ITEMS);
    return (
        <nav aria-label="أقسام الداشبورد" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = item.href === activeHref;
                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-11 items-center gap-3 rounded-chip border-s-4 px-3 font-medium transition-colors ${
                            active
                                ? "border-brand bg-brand font-bold text-navy-900"
                                : "border-transparent text-ink-soft hover:text-ink"
                        }`}
                    >
                        <Icon className="size-5 shrink-0" />
                        <span className="min-w-0 break-words">{item.label}</span>
                    </Link>
                );
            })}
        </nav>
    );
}

function Brand() {
    return (
        <Link
            href="/admin"
            className="flex min-w-0 items-center gap-3"
            aria-label={`${siteConfig.name} - داشبورد الإدارة`}
        >
            <Image
                src={logoImage}
                alt=""
                sizes="120px"
                className="h-10 w-auto shrink-0 [filter:drop-shadow(0_0_1px_rgba(255,255,255,0.6))]"
            />
            <span className="min-w-0">
                <span
                    dir="ltr"
                    lang="en"
                    className="block truncate font-score text-xl font-bold uppercase tracking-wide"
                >
                    EGY <span className="text-brand">BASKETBALL</span>
                </span>
                <span className="block text-sm text-ink-soft">داشبورد الإدارة</span>
            </span>
        </Link>
    );
}

function LogoutButton({ className = "" }: { className?: string }) {
    const [loggingOut, setLoggingOut] = useState(false);

    async function logout() {
        if (loggingOut) return;
        setLoggingOut(true);
        try {
            await fetch("/api/admin/logout", { method: "POST" });
        } catch {
            // Even if the request fails, leave the dashboard: the proxy
            // will send us back to login on the next protected request
            // once the cookie is gone or expires.
        }
        // Full reload on purpose: drop all dashboard state after logout.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/admin/login");
    }

    return (
        <button
            type="button"
            onClick={logout}
            disabled={loggingOut}
            className={`inline-flex min-h-11 items-center rounded-chip px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-white/10 hover:text-ink disabled:opacity-50 ${className}`}
        >
            {loggingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
        </button>
    );
}

export function AdminShell({ children }: { children: ReactNode }) {
    const { status, error, retry } = useAdmin();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const menuToggleRef = useRef<HTMLButtonElement>(null);
    // Focus trap (Stage 4 a11y): Tab cycles in the open mobile menu,
    // Escape closes and returns focus to the toggle.
    useFocusTrap(menuRef, menuOpen, () => {
        setMenuOpen(false);
        menuToggleRef.current?.focus();
    });

    return (
        <div className="mx-auto flex w-full max-w-[110rem] items-stretch">
            {/* Desktop sidebar (start side = right in RTL) */}
            <aside className="sticky top-0 hidden h-dvh w-72 shrink-0 flex-col gap-6 overflow-y-auto border-e border-white/10 bg-navy-950/60 px-5 py-6 lg:flex">
                <Brand />
                <ModeBadge />
                <Suspense fallback={null}>
                    <NavLinks />
                </Suspense>
                <div className="mt-auto flex flex-col items-start gap-1">
                    <Link
                        href="/"
                        className="inline-flex min-h-11 items-center rounded-chip px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-white/10 hover:text-ink"
                    >
                        العودة للموقع العام
                    </Link>
                    <LogoutButton />
                </div>
            </aside>

            <div className="min-w-0 flex-1">
                {/* Mobile top bar */}
                <header className="glass-strong sticky top-0 z-50 lg:hidden">
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <Brand />
                        <button
                            ref={menuToggleRef}
                            type="button"
                            onClick={() => setMenuOpen((open) => !open)}
                            aria-expanded={menuOpen}
                            aria-label={menuOpen ? "إغلاق القائمة" : "فتح القائمة"}
                            className="flex size-11 shrink-0 items-center justify-center rounded-chip text-ink hover:bg-white/10"
                        >
                            {menuOpen ? (
                                <CloseIcon className="size-6" />
                            ) : (
                                <MenuIcon className="size-6" />
                            )}
                        </button>
                    </div>
                    {menuOpen ? (
                        <div ref={menuRef} className="border-t border-white/10 px-4 py-4">
                            <ModeBadge />
                            <div className="mt-4">
                                <Suspense fallback={null}>
                                    <NavLinks onNavigate={() => setMenuOpen(false)} />
                                </Suspense>
                            </div>
                            <div className="mt-3 flex flex-wrap items-center gap-1">
                                <Link
                                    href="/"
                                    className="inline-flex min-h-11 items-center rounded-chip px-3 text-sm font-medium text-ink-soft hover:bg-white/10 hover:text-ink"
                                >
                                    العودة للموقع العام
                                </Link>
                                <LogoutButton />
                            </div>
                        </div>
                    ) : null}
                </header>

                <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
                    {status === "loading" ? (
                        <LoadingState
                            label="جارٍ تحميل بيانات الداشبورد..."
                            hint="أول فتح بعد فترة ممكن ياخد ثواني لحد ما قاعدة البيانات تصحى، وبعدها الصفحات بتفتح أسرع."
                        />
                    ) : status === "error" ? (
                        <div className="flex flex-col items-center gap-4">
                            <ErrorState
                                title="تعذّر تحميل الداشبورد"
                                description={
                                    error ?? "حدث خطأ أثناء تحميل البيانات. حاول مرة أخرى."
                                }
                                onRetry={retry}
                                className="w-full max-w-xl"
                            />
                            <Button variant="ghost" href="/">
                                العودة للموقع العام
                            </Button>
                        </div>
                    ) : (
                        children
                    )}
                </main>
            </div>
        </div>
    );
}
