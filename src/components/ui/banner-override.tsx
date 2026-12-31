"use client";

import { useEffect, useState, type ReactNode } from "react";

// Banner overrides uploaded from the dashboard, stored in Neon
// (banner_overrides) and served to every visitor via
// /api/content/banners. Key format: "zone:<slug>" / "service:<title>".
// The old localStorage copy is only a fallback when the database has
// no override for the slot (pre-migration device edits).
export const BANNER_OVERRIDES_KEY = "egy-banner-overrides";

export function readBannerOverrides(): Record<string, string> {
    try {
        const raw = window.localStorage.getItem(BANNER_OVERRIDES_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : {};
        return typeof parsed === "object" && parsed !== null
            ? (parsed as Record<string, string>)
            : {};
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
