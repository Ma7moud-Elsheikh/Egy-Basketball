"use client";

import { motionConfig } from "@/lib/motion";
import { useRef, type ElementType, type ReactNode } from "react";
import { useReveal } from "./use-reveal";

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
    useReveal(ref, { delay, y });
    return (
        <Tag ref={ref} className={className}>
            {children}
        </Tag>
    );
}
