"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CloseIcon, MenuIcon, SearchIcon } from "@/components/ui/icons";
import { activeNavHref, type NavItem } from "@/config/navigation";
import { routes } from "@/lib/routes";
import { useFocusTrap } from "@/lib/use-focus-trap";
import {
    isMoreMenuOpen,
    moreMenuClose,
    moreMenuClosed,
    moreMenuHoverEnter,
    moreMenuHoverLeave,
    moreMenuToggleClick,
    moreMenuTrapActive,
    type MoreMenuState,
} from "./more-menu-state";
import { SearchField } from "./search-field";

// Desktop links, the search box, and the mobile menu (button and panel).
// Rendered as a fragment so the header controls the layout. The items come
// from the server header, already filtered by data availability.
export function MainNav({
    items,
    moreItems,
    mobileItems,
}: {
    items: readonly NavItem[];
    moreItems: readonly NavItem[];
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

    // "المزيد" dropdown (phase 4): hover-open and click-pinned are
    // separate states (see more-menu-state.ts). The first click on a
    // hover-open menu pins it, the second closes it; mouse-leave closes
    // only an unpinned menu; touch/keyboard opens on the first click.
    // Like the mobile menu, the state counts only for its own page.
    const [more, setMore] = useState<{ path: string | null; state: MoreMenuState }>({
        path: null,
        state: moreMenuClosed,
    });
    const moreState = more.path === pathname ? more.state : moreMenuClosed;
    const moreOpen = isMoreMenuOpen(moreState);
    const setMoreState = (state: MoreMenuState) => setMore({ path: pathname, state });
    const [moreFocusPath, setMoreFocusPath] = useState<string | null>(null);
    const moreFocusInside = moreFocusPath === pathname;
    const moreRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!moreOpen) return;
        const onPointerDown = (event: PointerEvent) => {
            if (!moreRef.current?.contains(event.target as Node)) {
                setMore({ path: pathname, state: moreMenuClose() });
            }
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") setMore({ path: pathname, state: moreMenuClose() });
        };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [moreOpen, pathname]);

    // Focus traps (Stage 4 a11y): Tab cycles inside the open menu;
    // Escape closes and returns focus to the toggle button.
    const mobileMenuRef = useRef<HTMLDivElement>(null);
    const mobileToggleRef = useRef<HTMLButtonElement>(null);
    const moreToggleRef = useRef<HTMLButtonElement>(null);
    useFocusTrap(mobileMenuRef, isOpen, () => {
        setOpenPath(null);
        mobileToggleRef.current?.focus();
    });
    // Trap focus only for click/keyboard-opened menus or when focus is
    // already inside — a passing hover must not hijack Tab.
    useFocusTrap(moreRef, moreMenuTrapActive(moreState, moreFocusInside), () => {
        setMoreState(moreMenuClose());
        moreToggleRef.current?.focus();
    });

    const hoverCapable = () =>
        typeof window !== "undefined" &&
        window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 1024px)").matches;

    const activeHref = activeNavHref(pathname, items);
    const moreActiveHref = activeNavHref(pathname, moreItems);
    const mobileActiveHref = activeNavHref(pathname, mobileItems);
    const searchActive = pathname === routes.search;

    return (
        <>
            <nav aria-label="القائمة الرئيسية" className="hidden items-center gap-1 lg:flex">
                {items.map((item) => {
                    const active = item.href === activeHref;
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            className={`relative inline-flex min-h-11 items-center rounded-chip px-2 text-sm xl:px-2.5 font-medium whitespace-nowrap transition-colors after:absolute after:inset-x-2 after:-bottom-1 after:h-0.5 after:rounded-full after:bg-brand after:transition-opacity after:content-[''] ${
                                active
                                    ? "text-ink after:opacity-100"
                                    : "text-ink-soft after:opacity-0 hover:text-ink"
                            }`}
                        >
                            {item.label}
                        </Link>
                    );
                })}
                {moreItems.length > 0 ? (
                    <div
                        ref={moreRef}
                        className="relative"
                        onMouseEnter={() =>
                            setMoreState(moreMenuHoverEnter(moreState, hoverCapable()))
                        }
                        onMouseLeave={() => setMoreState(moreMenuHoverLeave(moreState))}
                        onFocus={() => setMoreFocusPath(pathname)}
                        onBlur={(event) => {
                            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                                setMoreFocusPath(null);
                            }
                        }}
                    >
                        <button
                            ref={moreToggleRef}
                            type="button"
                            aria-haspopup="menu"
                            aria-expanded={moreOpen}
                            onClick={() => setMoreState(moreMenuToggleClick(moreState))}
                            className={`relative flex min-h-11 items-center gap-1 rounded-chip px-2 text-sm xl:px-2.5 font-medium whitespace-nowrap transition-colors after:absolute after:inset-x-2 after:-bottom-1 after:h-0.5 after:rounded-full after:bg-brand after:transition-opacity after:content-[''] ${
                                moreActiveHref
                                    ? "text-ink after:opacity-100"
                                    : "text-ink-soft after:opacity-0 hover:text-ink"
                            }`}
                        >
                            المزيد
                            <span
                                aria-hidden="true"
                                className={`text-[10px] transition-transform ${moreOpen ? "rotate-180" : ""}`}
                            >
                                ▾
                            </span>
                        </button>
                        {moreOpen ? (
                            // The pt-2 padding bridges the visual gap between the
                            // button and the menu: it is part of this element, so
                            // moving the mouse down into the menu never leaves the
                            // hover area (a margin gap closed the menu mid-move).
                            <div className="absolute start-0 top-full z-50 pt-2">
                                <div
                                    role="menu"
                                    className="min-w-52 rounded-card border border-white/10 bg-navy-900/95 p-2 shadow-xl"
                                >
                                    {moreItems.map((item) => {
                                        const active = item.href === moreActiveHref;
                                        return (
                                            <Link
                                                key={item.href}
                                                href={item.href}
                                                role="menuitem"
                                                aria-current={active ? "page" : undefined}
                                                onClick={() => setMoreState(moreMenuClose())}
                                                className={`flex min-h-11 items-center rounded-chip border-s-2 px-4 text-sm font-medium transition-colors ${
                                                    active
                                                        ? "border-brand bg-white/5 text-ink"
                                                        : "border-transparent text-ink-soft hover:bg-white/5 hover:text-ink"
                                                }`}
                                            >
                                                {item.label}
                                            </Link>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </nav>

            <div className="ms-auto flex shrink-0 items-center gap-1 min-[400px]:gap-2">
                {/* Wide screens have room for the full search box */}
                <SearchField id="header-search" className="hidden w-64 xl:block" />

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
                    ref={mobileToggleRef}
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
                    ref={mobileMenuRef}
                    id="mobile-menu"
                    className="absolute inset-x-0 top-full border-b border-white/10 bg-navy-900/95 lg:hidden"
                >
                    <div className="mx-auto max-w-7xl px-4 pt-4">
                        <SearchField id="mobile-search" />
                    </div>

                    <nav aria-label="القائمة الرئيسية للموبايل">
                        <ul className="mx-auto flex max-w-7xl flex-col gap-1 p-4">
                            {mobileItems.map((item) => {
                                const active = item.href === mobileActiveHref;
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
