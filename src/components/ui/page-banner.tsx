import Image, { type StaticImageData } from "next/image";
import type { ReactNode } from "react";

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
export function PageBanner({ image, title, description, children, className = "" }: PageBannerProps) {
    return (
        // `isolate` keeps the background layers below the text inside this banner
        <header
            className={`relative isolate overflow-hidden rounded-panel border border-white/10 bg-navy-800 px-6 py-8 sm:px-10 sm:py-12 ${className}`}
        >
            <Image
                src={image}
                alt=""
                fill
                priority
                sizes="(min-width: 1280px) 1280px, 100vw"
                className="-z-10 object-cover"
            />
            <div aria-hidden="true" className="absolute inset-0 -z-10 bg-navy-900/55 sm:bg-transparent" />
            <div
                aria-hidden="true"
                className="absolute inset-0 -z-10 bg-[linear-gradient(to_left,rgba(11,18,32,0.92),rgba(11,18,32,0.6)_55%,rgba(11,18,32,0.2))]"
            />

            <div className="relative max-w-3xl">
                <h1 className="font-display text-4xl leading-tight sm:text-5xl">{title}</h1>
                {description ? <p className="mt-3 text-ink-muted">{description}</p> : null}
                {children}
            </div>
        </header>
    );
}
