"use client";

import { motionConfig } from "@/lib/motion";
import { useRef, type ElementType, type ReactNode } from "react";
import { useReveal } from "./use-reveal";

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
    useReveal(ref, { y, staggerChildren: maxItems });
    return (
        <Tag ref={ref} className={className}>
            {children}
        </Tag>
    );
}
