import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

export type Fact = {
    label: string;
    value: ReactNode;
};

type FactListProps = {
    facts: readonly Fact[];
    className?: string;
};

// A card of "label: value" rows. A row whose value is empty is left out,
// so pages can pass every possible fact and only the known ones are shown.
export function FactList({ facts, className = "" }: FactListProps) {
    const visible = facts.filter(
        (fact) =>
            fact.value !== null && fact.value !== undefined && fact.value !== "" && fact.value !== false,
    );

    return (
        <Card variant="solid" className={className}>
            <dl>
                {visible.map((fact) => (
                    <div
                        key={fact.label}
                        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-white/10 px-5 py-3 first:border-t-0"
                    >
                        <dt className="text-ink-muted">{fact.label}</dt>
                        <dd className="min-w-0 font-medium">{fact.value}</dd>
                    </div>
                ))}
            </dl>
        </Card>
    );
}
