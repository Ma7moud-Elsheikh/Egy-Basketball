import type { ReactNode } from "react";

export type Stat = {
    label: string;
    value: ReactNode;
    /** Small note under the value. */
    hint?: string;
};

type StatGridProps = {
    stats: readonly Stat[];
    className?: string;
};

// A grid of number cards (for example rank, wins, points).
export function StatGrid({ stats, className = "" }: StatGridProps) {
    return (
        <dl className={`grid grid-cols-2 gap-3 sm:grid-cols-4 ${className}`}>
            {stats.map((stat) => (
                <div key={stat.label} className="surface-solid rounded-card min-w-0 p-4">
                    <dt className="text-sm text-ink-muted">{stat.label}</dt>
                    <dd className="font-score mt-1 text-3xl font-bold tabular-nums">{stat.value}</dd>
                    {stat.hint ? (
                        <dd className="mt-1 truncate text-xs text-ink-muted">{stat.hint}</dd>
                    ) : null}
                </div>
            ))}
        </dl>
    );
}
