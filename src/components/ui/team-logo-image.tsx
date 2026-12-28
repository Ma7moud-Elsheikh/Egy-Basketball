"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * The actual logo image inside TeamLogo. If the file/URL fails to load
 * (broken remote URL entered in the dashboard, missing file), it falls
 * back to the same coloured initials badge as a team with no logo —
 * never a blank/broken circle. Batch 7 (2026-12-26).
 */
export function TeamLogoImage({
    src,
    className,
    initials,
    hue,
}: {
    src: string;
    className: string;
    initials: string;
    hue: number;
}) {
    const [failed, setFailed] = useState(false);

    if (failed) {
        return (
            <span
                aria-hidden="true"
                className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 font-bold text-white ${className}`}
                style={{
                    background: `linear-gradient(135deg, hsl(${hue} 55% 32%), hsl(${(hue + 40) % 360} 60% 20%))`,
                    fontSize: "clamp(0.65rem, 38%, 1.6rem)",
                }}
            >
                {initials}
            </span>
        );
    }

    // Local logos go through next/image for a small resized copy; a remote
    // URL entered in the dashboard keeps a plain <img> because next/image
    // needs its host configured.
    if (!src.startsWith("/")) {
        return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
                src={src}
                alt=""
                loading="lazy"
                onError={() => setFailed(true)}
                className={`shrink-0 rounded-full bg-navy-700 object-cover ${className}`}
            />
        );
    }

    return (
        <span
            aria-hidden="true"
            className={`relative shrink-0 overflow-hidden rounded-full bg-navy-700 ${className}`}
        >
            <Image
                src={src}
                alt=""
                fill
                sizes="112px"
                className="object-cover"
                onError={() => setFailed(true)}
            />
        </span>
    );
}
