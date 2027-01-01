"use client";

import { useEffect, useState, type ReactNode } from "react";

// Banner overrides uploaded from the dashboard, stored in Neon
// (banner_overrides) and served to every visitor via
// /api/content/banners. Slots and keys come from the shared registry
// (lib/banner-slots.ts); this client component serves the card sites
// (home services, /zones), while destination page headers read the
// same overrides server-side. The old localStorage copy is only a
// fallback when the database has no override for the slot
// (pre-migration device edits).
export const BANNER_OVERRIDES_KEY = "egy-banner-overrides";

export function readBannerOverrides(): Record<string, string> {
    try {
        const raw = window.localStorage.getItem(BANNER_OVERRIDES_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : {};
        if (typeof parsed !== "object" || parsed === null) return {};
        // URLs only: legacy device-local data URLs are dropped, never
        // displayed as if published and never sent to the database.
        return Object.fromEntries(
            Object.entries(parsed as Record<string, unknown>).filter(
                (entry): entry is [string, string] =>
                    typeof entry[1] === "string" &&
                    /^(https:\/\/\S+|\/images\/[\w./-]+)$/.test(entry[1]),
            ),
        );
    } catch {
        return {};
    }
}

let remoteCache: Promise<Record<string, string>> | null = null;
function fetchRemoteOverrides(): Promise<Record<string, string>> {
    remoteCache ??= fetch("/api/content/banners", {
        headers: { accept: "application/json" },
    })
        .then(async (response) => {
            if (!response.ok) return {};
            const payload: unknown = await response.json().catch(() => null);
            if (
                typeof payload === "object" &&
                payload !== null &&
                typeof (payload as { overrides?: unknown }).overrides === "object" &&
                (payload as { overrides?: unknown }).overrides !== null
            ) {
                return (payload as { overrides: Record<string, string> }).overrides;
            }
            return {};
        })
        .catch(() => ({}));
    return remoteCache;
}

export function BannerOverride({
    overrideKey,
    className,
    children,
}: {
    overrideKey: string;
    className?: string;
    children: ReactNode;
}) {
    const [src, setSrc] = useState<string | null>(null);
    useEffect(() => {
        let cancelled = false;
        fetchRemoteOverrides().then((overrides) => {
            if (cancelled) return;
            setSrc(overrides[overrideKey] ?? readBannerOverrides()[overrideKey] ?? null);
        });
        return () => {
            cancelled = true;
        };
    }, [overrideKey]);
    if (!src) return <>{children}</>;
    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className={`${className ?? ""} object-cover`} />
    );
}
