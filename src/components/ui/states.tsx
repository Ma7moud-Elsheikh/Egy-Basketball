import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AlertIcon, InboxIcon } from "@/components/ui/icons";

// Loading, empty and error states shared by every page.

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** A decorative loading bar. Group it inside an element that announces the loading state. */
export function Skeleton({ className = "" }: { className?: string }) {
    return (
        <div aria-hidden="true" className={`skeleton-delayed animate-pulse rounded-chip bg-white/10 ${className}`} />
    );
}

const lineWidths = ["w-full", "w-5/6", "w-2/3"];

/** Skeleton for a card: a title bar followed by text lines. */
export function CardSkeleton({ lines = 3, className = "" }: { lines?: number; className?: string }) {
    return (
        <Card className={`p-6 ${className}`}>
            <div role="status" className="flex flex-col gap-3">
                <span className="sr-only">جارٍ التحميل</span>
                <Skeleton className="h-6 w-1/3" />
                {Array.from({ length: lines }, (_, index) => (
                    <Skeleton key={index} className={`h-4 ${lineWidths[index % lineWidths.length]}`} />
                ))}
            </div>
        </Card>
    );
}

/** Centered spinner for page-level loading. */
export function LoadingState({
    label = "جارٍ التحميل...",
    hint,
}: {
    label?: string;
    hint?: string;
}) {
    return (
        <div role="status" className="flex flex-col items-center gap-3 p-8 text-ink-muted">
            <span
                aria-hidden="true"
                className="size-8 animate-spin rounded-full border-2 border-white/20 border-t-brand"
            />
            <span>{label}</span>
            {hint ? <span className="text-sm">{hint}</span> : null}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Empty
// ---------------------------------------------------------------------------

type EmptyStateProps = {
    title: string;
    description?: string;
    /** Defaults to an inbox icon. */
    icon?: ReactNode;
    /** Optional call to action, for example a <Button>. */
    action?: ReactNode;
    className?: string;
};

/** Shown when a list or page has no content. */
export function EmptyState({ title, description, icon, action, className = "" }: EmptyStateProps) {
    return (
        <Card className={`flex flex-col items-center gap-3 p-8 text-center ${className}`}>
            <div
                aria-hidden="true"
                className="flex size-14 items-center justify-center rounded-full bg-white/10 text-ink-muted"
            >
                {icon ?? <InboxIcon className="size-7" />}
            </div>
            <p className="text-lg font-bold">{title}</p>
            {description ? <p className="max-w-md text-ink-muted">{description}</p> : null}
            {action ? <div className="mt-2">{action}</div> : null}
        </Card>
    );
}

// ---------------------------------------------------------------------------
// Error
// ---------------------------------------------------------------------------

type ErrorStateProps = {
    title?: string;
    description?: string;
    /** When provided, a retry button is shown. Only pass it from a Client Component. */
    onRetry?: () => void;
    className?: string;
};

/** Shown when something fails. */
export function ErrorState({
    title = "حدث خطأ غير متوقع",
    description = "تعذّر تحميل هذه الصفحة. حاول مرة أخرى بعد قليل.",
    onRetry,
    className = "",
}: ErrorStateProps) {
    return (
        <Card
            role="alert"
            className={`flex flex-col items-center gap-3 p-8 text-center ${className}`}
        >
            <div
                aria-hidden="true"
                className="flex size-14 items-center justify-center rounded-full bg-status-live-surface text-status-live"
            >
                <AlertIcon className="size-7" />
            </div>
            <p className="text-lg font-bold">{title}</p>
            <p className="max-w-md text-ink-muted">{description}</p>
            {onRetry ? (
                <Button variant="secondary" onClick={onRetry} className="mt-2">
                    حاول مرة أخرى
                </Button>
            ) : null}
        </Card>
    );
}
