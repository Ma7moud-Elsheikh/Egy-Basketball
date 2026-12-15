// Shared animation settings. Keep every animation "light":
// short durations, small distances, and only opacity/transform changes.

export const motionConfig = {
    duration: {
        fast: 0.3,
        base: 0.5,
        slow: 0.6,
    },
    ease: {
        out: "power2.out",
        inOut: "power2.inOut",
    },
    // Slide distances in pixels.
    distance: {
        sm: 8,
        md: 16,
    },
    // Delay between consecutive items in a staggered group, in seconds.
    stagger: 0.08,
    // Animation starts when the element top reaches 88% of the viewport height.
    scrollStart: "top 88%",
} as const;
