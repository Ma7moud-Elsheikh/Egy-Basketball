"use client";

import { useState } from "react";
import { ShareIcon } from "@/components/ui/icons";

type ShareLinkButtonProps = {
    /** Text sent with the link. */
    shareText: string;
    className?: string;
};

/**
 * Generic page sharing (competition, article, club...): the device share
 * sheet when available, otherwise copy the link. This is the visitor's own
 * sharing only — it never posts to or links the client's channels.
 */
export function ShareLinkButton({ shareText, className = "" }: ShareLinkButtonProps) {
    const [copied, setCopied] = useState(false);

    async function share() {
        const url = window.location.href;
        if (navigator.share) {
            try {
                await navigator.share({ title: shareText, text: shareText, url });
                return;
            } catch {
                // The visitor dismissed the sheet: fall through to copying.
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2500);
        } catch {
            setCopied(false);
        }
    }

    return (
        <button
            type="button"
            onClick={share}
            className={`inline-flex min-h-11 items-center gap-2 rounded-chip bg-white/10 px-4 text-sm font-medium transition-colors hover:bg-white/15 ${className}`}
        >
            <ShareIcon className="size-5" />
            {copied ? "تم نسخ الرابط" : "مشاركة"}
            <span aria-live="polite" className="sr-only">
                {copied ? "تم نسخ رابط الصفحة" : ""}
            </span>
        </button>
    );
}
