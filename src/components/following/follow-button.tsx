"use client";

import { StarIcon } from "@/components/ui/icons";
import type { FollowKind } from "@/lib/follows";
import { useFollows } from "./use-follows";

type FollowButtonProps = {
    kind: FollowKind;
    id: string;
    name: string;
    slug: string;
    className?: string;
};

/**
 * Follow/unfollow a team or club. Stored on this device only (no account);
 * followed items collect on the «متابعاتي» page.
 */
export function FollowButton({ kind, id, name, slug, className = "" }: FollowButtonProps) {
    const { ready, toggle, following } = useFollows();
    const active = ready && following(kind, id);

    return (
        <button
            type="button"
            aria-pressed={active}
            aria-label={active ? `إلغاء متابعة ${name}` : `متابعة ${name}`}
            onClick={() => toggle({ kind, id, name, slug })}
            className={`inline-flex min-h-11 items-center gap-2 rounded-chip px-4 font-medium transition-colors ${
                active
                    ? "bg-brand text-navy-900 hover:bg-brand-hover"
                    : "bg-white/10 text-ink hover:bg-white/15"
            } ${className}`}
        >
            <StarIcon className="size-5" filled={active} />
            {active ? "بتتابعه" : "تابع"}
        </button>
    );
}
