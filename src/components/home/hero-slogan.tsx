"use client";

import { Kaushan_Script } from "next/font/google";
import { useEffect, useRef } from "react";

// Handwritten brush font, used only for this slogan.
// preload: false — a decorative slogan font must not compete with the
// body/display fonts for the critical path (Stage 4 font review).
const script = Kaushan_Script({
    subsets: ["latin"],
    weight: "400",
    display: "swap",
    preload: false,
});

type HeroSloganProps = {
    className?: string;
};

// The slogan "More Than Just Games": three tilted lines of brush lettering, an orange crown
// attached to the end of the first word, and an orange swoosh under the text.
// The crown and the swoosh are drawn as SVG. Keep the lines in sync with `siteConfig.heroSlogan`.
export function HeroSlogan({ className = "" }: HeroSloganProps) {
    // Replay the crown/swoosh animation on EVERY page load and every
    // return to the home page, not just the first mount: restarting the
    // CSS animations through the Web Animations API covers client-side
    // returns, and the pageshow listener covers back/forward-cache
    // restores, where React does not remount at all.
    const rootRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const replay = () => {
            rootRef.current
                ?.querySelectorAll(".hero-crown, .hero-swoosh path")
                .forEach((element) => {
                    element.getAnimations().forEach((animation) => {
                        animation.cancel();
                        animation.play();
                    });
                });
        };
        replay();
        const onPageShow = (event: PageTransitionEvent) => {
            if (event.persisted) replay();
        };
        window.addEventListener("pageshow", onPageShow);
        return () => window.removeEventListener("pageshow", onPageShow);
    }, []);

    return (
        <div ref={rootRef} dir="ltr" lang="en" className={`relative w-fit -rotate-6 text-white ${className}`}>
            <p
                className={`${script.className} text-3xl leading-[1.05] drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)] sm:text-4xl lg:text-5xl`}
            >
                <span className="block">
                    {/* The crown is positioned against this word, so it always sits right next to it */}
                    <span className="relative inline-block">
                        More
                        {/* Crown: decorative */}
                        <svg
                            viewBox="0 0 52 40"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={3.2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                            focusable="false"
                            className="hero-crown absolute left-full top-0 ml-1 w-7 -translate-y-1/3 rotate-12 text-brand sm:w-9"
                        >
                            <path d="M5 33 9 12l11 11 6-17 6 17 11-11 4 21z" />
                            <circle cx="9" cy="9" r="2.2" fill="currentColor" stroke="none" />
                            <circle cx="26" cy="3.4" r="2.2" fill="currentColor" stroke="none" />
                            <circle cx="43" cy="9" r="2.2" fill="currentColor" stroke="none" />
                        </svg>
                    </span>
                </span>
                <span className="block">Than Just</span>
                <span className="block">Games</span>
            </p>

            {/* Swoosh: decorative */}
            <svg
                viewBox="0 0 200 22"
                fill="none"
                stroke="currentColor"
                strokeWidth={5}
                strokeLinecap="round"
                aria-hidden="true"
                focusable="false"
                className="hero-swoosh mt-1 w-full text-brand"
            >
                <path d="M3 15C45 4 120 3 197 12" />
            </svg>
        </div>
    );
}
