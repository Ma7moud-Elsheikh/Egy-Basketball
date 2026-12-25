"use client";

import { useSyncExternalStore, type ReactNode } from "react";

// Demo banner overrides uploaded from the dashboard on this device.
// Key format: "zone:<slug>" / "service:<title>". Without a backend the
// override shows on this device only (documented in the dashboard).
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

export function BannerOverride({
    overrideKey,
    className,
    children,
}: {
    overrideKey: string;
    className?: string;
    children: ReactNode;
}) {
    const src = useSyncExternalStore(
        () => () => {},
        () => readBannerOverrides()[overrideKey] ?? null,
        () => null,
    );
    if (!src) return <>{children}</>;
    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className={`${className ?? ""} object-cover`} />
    );
}
