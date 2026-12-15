"use client";

import { gsap, useGSAP } from "@/lib/gsap-client";
import { motionConfig } from "@/lib/motion";
import { useRef, type ElementType, type ReactNode } from "react";

type RevealProps = {
    children: ReactNode;
    className?: string;
    /** HTML element to render. Defaults to a div. */
    as?: ElementType;
    /** Delay in seconds before the animation starts. */
    delay?: number;
    /** Distance in pixels the element slides up from. */
    y?: number;
};

// Fades an element in and slides it up once, when it scrolls into view.
// If the user prefers reduced motion, nothing is animated and the content stays visible.
export function Reveal({
    children,
    className,
    as: Tag = "div",
    delay = 0,
    y = motionConfig.distance.md,
}: RevealProps) {
    const ref = useRef<HTMLElement>(null);

    useGSAP(
        () => {
            const element = ref.current;
            if (!element) return;

            const mm = gsap.matchMedia();

            mm.add("(prefers-reduced-motion: no-preference)", () => {
                gsap.from(element, {
                    autoAlpha: 0,
                    y,
                    delay,
                    duration: motionConfig.duration.base,
                    ease: motionConfig.ease.out,
                    scrollTrigger: {
                        trigger: element,
                        start: motionConfig.scrollStart,
                        once: true,
                    },
                });
            });

            return () => mm.revert();
        },
        { scope: ref },
    );

    return (
        <Tag ref={ref} className={className}>
            {children}
        </Tag>
    );
}
