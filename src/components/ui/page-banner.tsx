"use client";

import Image, { type StaticImageData } from "next/image";
import { useState, type ReactNode } from "react";
import fallbackBanner from "@/assets/images/banner-arena.webp";

type PageBannerProps = {
    /** Background image: a static import, or a public/ path (category banners). */
    image: StaticImageData | string;
    /** The page title. It is rendered as the <h1> of the page. */
    title: string;
    description?: string;
    /** Extra content under the description, for example chips. */
    children?: ReactNode;
    className?: string;
};

// Page header with a background image. The text sits on the start side (the right in this
// right-to-left layout), where the banner images are intentionally dark and empty.
// A dark fade keeps the text readable, and a stronger one is added on small screens,
// where the text spans the whole width.
//
// Mahmoud's 2026-12-25 edit: the banner area was too small on the matches page
// and every page sharing this section. The banner now has a real minimum
// height and generous padding on every page; each page keeps its own image
// untouched — only the size/shape/gradient live here.
export function PageBanner({ image, title, description, children, className = "" }: PageBannerProps) {
    // A saved banner override can point at a dead URL (deleted upload,
    // stale data URL): never show a broken hero — fall back to the
    // built-in arena artwork on load error.
    const [src, setSrc] = useState<StaticImageData | string>(image);
    return (
        // `isolate` keeps the background layers below the text inside this banner
        <header
            className={`relative isolate flex min-h-56 items-center overflow-hidden rounded-panel border border-white/10 bg-navy-800 px-6 py-10 shadow-lg shadow-navy-900/40 sm:min-h-72 sm:px-10 sm:py-14 lg:min-h-80 lg:px-14 ${className}`}
        >
            <Image
                src={src}
                onError={() => {
                    if (src !== fallbackBanner) setSrc(fallbackBanner);
                }}
                alt=""
                fill
                priority
                sizes="(min-width: 1280px) 1280px, 100vw"
                className="-z-10 object-cover"
            />
            <div aria-hidden="true" className="absolute inset-0 -z-10 bg-navy-900/55 sm:bg-transparent" />
            {/* Start-side fade for text, plus a bottom fade so the banner
                settles into the page instead of ending on a hard edge. */}
            <div
                aria-hidden="true"
                className="absolute inset-0 -z-10 bg-[linear-gradient(to_left,rgba(11,18,32,0.94),rgba(11,18,32,0.62)_52%,rgba(11,18,32,0.18)_82%,rgba(11,18,32,0.08)),linear-gradient(to_top,rgba(11,18,32,0.55),rgba(11,18,32,0)_45%)]"
            />
            {/* Brand accent along the bottom edge, same on every page. */}
            <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 -z-10 h-1 bg-[linear-gradient(to_left,#f26a1b,rgba(242,106,27,0.25)_55%,transparent)]"
            />

            <div className="relative max-w-3xl">
                <h1 className="font-display text-4xl leading-tight sm:text-5xl lg:text-6xl">
                    {title}
                </h1>
                {description ? (
                    <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
                        {description}
                    </p>
                ) : null}
                {children}
            </div>
        </header>
    );
}
