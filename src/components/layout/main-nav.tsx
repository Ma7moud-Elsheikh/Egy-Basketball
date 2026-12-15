"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseIcon, MenuIcon, SearchIcon } from "@/components/ui/icons";
import type { NavItem } from "@/config/navigation";
import { routes } from "@/lib/routes";
import { SearchField } from "./search-field";

function isActive(pathname: string, href: string): boolean {
    if (href === routes.home) return pathname === routes.home;
    return pathname === href || pathname.startsWith(`${href}/`);
}

// Desktop links, the search box, and the mobile menu (button and panel).
// Rendered as a fragment so the header controls the layout. The items come
// from the server header, already filtered by data availability.
export function MainNav({
    items,
    mobileItems,
}: {
    items: readonly NavItem[];
    mobileItems: readonly NavItem[];
}) {
    const pathname = usePathname();

    // The menu counts as open only for the page where it was opened.
    // Navigating (even with the browser's back button) closes it without an effect.
    const [openPath, setOpenPath] = useState<string | null>(null);
    const isOpen = openPath === pathname;

    // Close with the Escape key while the menu is open.
    useEffect(() => {
        if (!isOpen) return;

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpenPath(null);
        };

        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [isOpen]);

    const searchActive = isActive(pathname, routes.search);

    return (
        <>
            <nav aria-label="القائمة الرئيسية" className="hidden items-center gap-1 lg:flex">
                {items.map((item) => {
                    const active = isActive(pathname, item.href);
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            className={`relative rounded-chip px-3 py-2 text-sm font-medium transition-colors after:absolute after:inset-x-3 after:-bottom-1 after:h-0.5 after:rounded-full after:bg-brand after:transition-opacity after:content-[''] ${
                                active
                                    ? "text-ink after:opacity-100"
                                    : "text-ink-soft after:opacity-0 hover:text-ink"
                            }`}
                        >
                            {item.label}
                        </Link>
                    );
                })}
            </nav>

            <div className="ms-auto flex items-center gap-2">
                {/* Wide screens have room for the full search box */}
                <SearchField id="header-search" className="hidden w-72 xl:block" />

                {/* Smaller screens get a shortcut icon (the mobile menu also has a search box) */}
                <Link
                    href={routes.search}
                    aria-label="بحث"
                    aria-current={searchActive ? "page" : undefined}
                    className={`inline-flex size-11 items-center justify-center rounded-chip transition-colors hover:bg-white/10 xl:hidden ${
                        searchActive ? "text-brand" : "text-ink"
                    }`}
                >
                    <SearchIcon className="size-6" />
                </Link>

                <button
                    type="button"
                    className="inline-flex size-11 items-center justify-center rounded-chip text-ink transition-colors hover:bg-white/10 lg:hidden"
                    aria-expanded={isOpen}
                    aria-controls="mobile-menu"
                    aria-label={isOpen ? "إغلاق القائمة" : "فتح القائمة"}
                    onClick={() => setOpenPath(isOpen ? null : pathname)}
                >
                    {isOpen ? <CloseIcon className="size-6" /> : <MenuIcon className="size-6" />}
                </button>
            </div>

            {isOpen ? (
                // A solid tint is used here instead of blur: a blurred element nested
                // inside the blurred header would not blur the page behind it.
                <div
                    id="mobile-menu"
                    className="absolute inset-x-0 top-full border-b border-white/10 bg-navy-900/95 lg:hidden"
                >
                    <div className="mx-auto max-w-7xl px-4 pt-4">
                        <SearchField id="mobile-search" />
                    </div>

                    <nav aria-label="القائمة الرئيسية للموبايل">
                        <ul className="mx-auto flex max-w-7xl flex-col gap-1 p-4">
                            {mobileItems.map((item) => {
                                const active = isActive(pathname, item.href);
                                return (
                                    <li key={item.href}>
                                        <Link
                                            href={item.href}
                                            aria-current={active ? "page" : undefined}
                                            className={`flex min-h-11 items-center rounded-chip border-s-2 px-4 text-base font-medium transition-colors ${
                                                active
                                                    ? "border-brand bg-white/5 text-ink"
                                                    : "border-transparent text-ink-soft hover:bg-white/5 hover:text-ink"
                                            }`}
                                        >
                                            {item.label}
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </nav>
                </div>
            ) : null}
        </>
    );
}
