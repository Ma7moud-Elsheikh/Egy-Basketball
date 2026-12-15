import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeftIcon } from "@/components/ui/icons";

type SectionHeadingProps = {
    title: string;
    /** Id of the heading, referenced by the section's aria-labelledby. */
    id?: string;
    /** Content shown before the title, for example a live indicator. */
    leading?: ReactNode;
    /** When set, a "view all" link is shown on the far side. */
    href?: string;
    linkLabel?: string;
    className?: string;
};

// Title row shared by every home page section and list page.
// An orange bar before the title gives each section a clear start.
export function SectionHeading({
    title,
    id,
    leading,
    href,
    linkLabel = "عرض الكل",
    className = "",
}: SectionHeadingProps) {
    return (
        <div className={`flex items-center justify-between gap-4 ${className}`}>
            <div className="flex items-center gap-3">
                {leading ?? (
                    <span aria-hidden="true" className="h-7 w-1.5 shrink-0 rounded-full bg-brand" />
                )}
                <h2 id={id} className="font-display text-2xl sm:text-3xl">
                    {title}
                </h2>
            </div>
            {href ? (
                <Link
                    href={href}
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand transition-colors hover:text-brand-hover"
                >
                    {linkLabel}
                    <ArrowLeftIcon className="size-4" />
                </Link>
            ) : null}
        </div>
    );
}
