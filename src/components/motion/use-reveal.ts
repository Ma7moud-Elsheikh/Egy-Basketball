"use client";

import { useLayoutEffect, type RefObject } from "react";
import { motionConfig } from "@/lib/motion";
import { isInOrAboveViewport, revealDelaySeconds, REVEAL_SAFETY_MS } from "./reveal-plan";

// Lightweight scroll reveal replacing GSAP + ScrollTrigger (Stage 4,
// 2026-12-31): the only animation the site ever used was a fade/slide-up
// once on scroll into view, which IntersectionObserver + a CSS transition
// does natively — dropping ~115 KB of GSAP from the initial bundle.
// Behaviour preserved: same distance/duration/stagger from motionConfig,
// once only, and prefers-reduced-motion means no hiding at all. Content
// is visible in SSR/no-JS; hiding happens in useLayoutEffect before paint.
//
// Phase 4 fix: an element already inside or above the viewport is never
// hidden (cards used to sit invisible until a scroll crossed the old
// container observer's -12% margin). Only below-the-fold elements wait,
// each observed on its own with rootMargin 0, the stagger delay is capped
// (~0.3s total), and a safety timer shows everything after ~1.2s even if
// the observer never fires.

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

        const targets = (
            staggerChildren !== undefined
                ? Array.from(root.children).slice(0, staggerChildren)
                : [root]
        ).filter((element): element is HTMLElement => element instanceof HTMLElement);
        if (targets.length === 0) return;

        const timers = new Set<number>();
        const pending = new Map<HTMLElement, number>(); // element -> stagger index

        const clearStyles = (element: HTMLElement) => {
            element.style.removeProperty("opacity");
            element.style.removeProperty("transform");
            element.style.removeProperty("transition");
            element.style.removeProperty("will-change");
        };

        const show = (element: HTMLElement) => {
            const index = pending.get(element);
            if (index === undefined) return;
            pending.delete(element);
            element.style.opacity = "1";
            element.style.transform = "translateY(0)";
            // Drop inline styles after the transition so later layout /
            // hover transforms are never fighting the reveal.
            const timer = window.setTimeout(
                () => {
                    timers.delete(timer);
                    clearStyles(element);
                },
                (revealDelaySeconds(index, delay, motionConfig.stagger) +
                    motionConfig.duration.base) *
                    1000 +
                    50,
            );
            timers.add(timer);
        };

        // Hide only what is fully below the fold. Anything already in or
        // above the viewport stays exactly as SSR rendered it: visible.
        const viewportHeight = window.innerHeight;
        for (const [index, element] of targets.entries()) {
            if (isInOrAboveViewport(element.getBoundingClientRect(), viewportHeight)) continue;
            const elementDelay = revealDelaySeconds(index, delay, motionConfig.stagger);
            element.style.opacity = "0";
            element.style.transform = `translateY(${y}px)`;
            element.style.transition = `opacity ${motionConfig.duration.base}s ease-out ${elementDelay}s, transform ${motionConfig.duration.base}s ease-out ${elementDelay}s`;
            element.style.willChange = "opacity, transform";
            pending.set(element, index);
        }
        if (pending.size === 0) return;

        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    observer.unobserve(entry.target);
                    show(entry.target as HTMLElement);
                }
                if (pending.size === 0) observer.disconnect();
            },
            { rootMargin: "0px", threshold: 0 },
        );
        for (const element of pending.keys()) observer.observe(element);

        // Safety net: never leave content hidden waiting on an observer
        // that may not fire (layout shifts, embedded webviews, ...).
        const safetyTimer = window.setTimeout(() => {
            timers.delete(safetyTimer);
            observer.disconnect();
            for (const element of [...pending.keys()]) show(element);
        }, REVEAL_SAFETY_MS);
        timers.add(safetyTimer);

        return () => {
            observer.disconnect();
            for (const timer of timers) window.clearTimeout(timer);
            for (const element of targets) clearStyles(element);
        };
    }, [ref, y, delay, staggerChildren]);
}
