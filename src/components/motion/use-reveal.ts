"use client";

import { useLayoutEffect, type RefObject } from "react";
import { motionConfig } from "@/lib/motion";

// Lightweight scroll reveal replacing GSAP + ScrollTrigger (Stage 4,
// 2026-12-31): the only animation the site ever used was a fade/slide-up
// once on scroll into view, which IntersectionObserver + a CSS transition
// does natively — dropping ~115 KB of GSAP from the initial bundle.
// Behaviour preserved: same distance/duration/stagger from motionConfig,
// once only, and prefers-reduced-motion means no hiding at all. Content
// is visible in SSR/no-JS; hiding happens in useLayoutEffect before paint.

type RevealOptions = {
    /** Distance in pixels elements slide up from. */
    y?: number;
    /** Delay in seconds before the animation starts. */
    delay?: number;
    /** Animate direct children one after another (capped) instead of the element itself. */
    staggerChildren?: number;
};

export function useReveal(ref: RefObject<HTMLElement | null>, options: RevealOptions = {}): void {
    const { y = motionConfig.distance.md, delay = 0, staggerChildren } = options;

    useLayoutEffect(() => {
        const root = ref.current;
        if (!root) return;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        if (typeof IntersectionObserver === "undefined") return;

        const targets =
            staggerChildren !== undefined
                ? Array.from(root.children).slice(0, staggerChildren) as HTMLElement[]
                : [root];
        if (targets.length === 0) return;

        for (const [index, element] of targets.entries()) {
            element.style.opacity = "0";
            element.style.transform = `translateY(${y}px)`;
            element.style.transition = `opacity ${motionConfig.duration.base}s ease-out ${
                delay + index * motionConfig.stagger
            }s, transform ${motionConfig.duration.base}s ease-out ${
                delay + index * motionConfig.stagger
            }s`;
            element.style.willChange = "opacity, transform";
        }

        const show = () => {
            for (const element of targets) {
                element.style.opacity = "1";
                element.style.transform = "translateY(0)";
            }
            // Drop inline styles after the transition so later layout /
            // hover transforms are never fighting the reveal.
            window.setTimeout(
                () => {
                    for (const element of targets) {
                        element.style.removeProperty("opacity");
                        element.style.removeProperty("transform");
                        element.style.removeProperty("transition");
                        element.style.removeProperty("will-change");
                    }
                },
                (delay + targets.length * motionConfig.stagger + motionConfig.duration.base) * 1000 +
                    50,
            );
        };

        // Start when the element top reaches ~88% of the viewport height
        // (the old ScrollTrigger "top 88%"), once.
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    observer.disconnect();
                    show();
                }
            },
            { rootMargin: "0px 0px -12% 0px", threshold: 0 },
        );
        observer.observe(root);
        return () => {
            observer.disconnect();
            for (const element of targets) {
                element.style.removeProperty("opacity");
                element.style.removeProperty("transform");
                element.style.removeProperty("transition");
                element.style.removeProperty("will-change");
            }
        };
    }, [ref, y, delay, staggerChildren]);
}
