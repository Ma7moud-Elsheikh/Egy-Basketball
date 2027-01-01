"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

type LiveRefreshProps = {
    /** Seconds between refreshes (before jitter). */
    intervalSeconds?: number;
};

/**
 * Delay until the next refresh: the base interval ± up to 25% random
 * jitter, so a crowd watching the same live match does not refresh in
 * lockstep and stampede the function/CDN once per interval.
 */
export function liveRefreshDelayMs(intervalSeconds: number, random: number = Math.random()): number {
    const jitterFactor = 0.75 + random * 0.5;
    return Math.round(intervalSeconds * 1000 * jitterFactor);
}

// Keeps a live match up to date by re-fetching the page data periodically.
// It refreshes only while the tab is visible, and once right when the tab
// becomes visible again. Render it ONLY while a match is live: when the
// match ends, the page stops rendering it and the refreshing stops on its
// own. Polling is the baseline; realtime can replace it later.
//
// Interval: 60s, not 15s. Scores here are entered by hand in the
// dashboard, not streamed — nothing on the page can change faster than
// a human save, and every refresh is a full RSC payload per viewer
// (4 requests/minute/viewer at 15s was pure Vercel invocation +
// bandwidth burn during a busy match). A minute still feels live for
// hand-entered scores, and returning to the tab refreshes immediately.
export function LiveRefresh({ intervalSeconds = 60 }: LiveRefreshProps) {
    const router = useRouter();

    useEffect(() => {
        let timer: number | undefined;
        const schedule = () => {
            timer = window.setTimeout(() => {
                if (document.visibilityState === "visible") router.refresh();
                schedule();
            }, liveRefreshDelayMs(intervalSeconds));
        };
        const refreshOnVisible = () => {
            if (document.visibilityState === "visible") router.refresh();
        };

        schedule();
        document.addEventListener("visibilitychange", refreshOnVisible);

        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", refreshOnVisible);
        };
    }, [router, intervalSeconds]);

    return null;
}
