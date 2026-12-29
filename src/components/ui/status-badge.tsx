import { matchStatusClasses, matchStatusLabels } from "@/lib/labels";
import type { MatchStatus } from "@/types";

type StatusBadgeProps = {
    status: MatchStatus;
    className?: string;
    /** Scheduled but kick-off passed: reads «بانتظار النتيجة», never
     * «قادمة» (2026-12-29 live test). Computed in the data layer. */
    awaitingResult?: boolean;
};

// Match status chip. The label is always written out, so color is never the only signal.
// The live status also shows a pulsing dot (the pulse stops when the user prefers reduced motion).
export function StatusBadge({ status, className = "", awaitingResult = false }: StatusBadgeProps) {
    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-chip px-3 py-1 text-sm font-medium ${matchStatusClasses[status]} ${className}`}
        >
            {status === "live" ? (
                <span className="relative flex size-2" aria-hidden="true">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />
                    <span className="relative inline-flex size-2 rounded-full bg-current" />
                </span>
            ) : null}
            {awaitingResult ? "بانتظار النتيجة" : matchStatusLabels[status]}
        </span>
    );
}
