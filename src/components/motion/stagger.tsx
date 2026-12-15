"use client";

import { gsap, useGSAP } from "@/lib/gsap-client";
import { motionConfig } from "@/lib/motion";
import { useRef, type ElementType, type ReactNode } from "react";

type StaggerProps = {
    children: ReactNode;
    className?: string;
    /** HTML element to render. Defaults to a div. */
    as?: ElementType;
    /** Distance in pixels each child slides up from. */
    y?: number;
    /** Maximum number of children to animate. The rest appear instantly. */
    maxItems?: number;
};

// Animates the direct children of this element one after another,
// once, when the group scrolls into view.
// Long lists should not be animated item by item, hence the `maxItems` cap.
export function Stagger({
    children,
    className,
    as: Tag = "div",
    y = motionConfig.distance.md,
    maxItems = 12,
}: StaggerProps) {
    const ref = useRef<HTMLElement>(null);

    useGSAP(
        () => {
            const container = ref.current;
            if (!container) return;

            const items = Array.from(container.children).slice(0, maxItems);
            if (items.length === 0) return;

            const mm = gsap.matchMedia();

            mm.add("(prefers-reduced-motion: no-preference)", () => {
                gsap.from(items, {
                    autoAlpha: 0,
                    y,
                    duration: motionConfig.duration.base,
                    ease: motionConfig.ease.out,
                    stagger: motionConfig.stagger,
                    scrollTrigger: {
                        trigger: container,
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
