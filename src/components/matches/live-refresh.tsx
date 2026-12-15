"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

type LiveRefreshProps = {
    /** Seconds between refreshes. */
    intervalSeconds?: number;
};

// Keeps a live match up to date by re-fetching the page data at a fixed interval.
// It refreshes only while the tab is visible, and once right when the tab becomes visible again.
// Render it ONLY while a match is live: when the match ends, the page stops rendering it
// and the refreshing stops on its own. Polling is the baseline; realtime can replace it later.
export function LiveRefresh({ intervalSeconds = 15 }: LiveRefreshProps) {
    const router = useRouter();

    useEffect(() => {
        const refreshIfVisible = () => {
            if (document.visibilityState === "visible") router.refresh();
        };

        const timer = window.setInterval(refreshIfVisible, intervalSeconds * 1000);
        document.addEventListener("visibilitychange", refreshIfVisible);

        return () => {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", refreshIfVisible);
        };
    }, [router, intervalSeconds]);

    return null;
}
