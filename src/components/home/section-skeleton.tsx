import { CardSkeleton, Skeleton } from "@/components/ui/states";

type SectionSkeletonProps = {
    /** Number of card placeholders. */
    cards?: number;
    /** Extra grid classes, for example "md:grid-cols-3". */
    gridClassName?: string;
    className?: string;
};

// Loading placeholder for a home page section: a title bar and some cards.
export function SectionSkeleton({
    cards = 1,
    gridClassName = "",
    className = "",
}: SectionSkeletonProps) {
    return (
        <section aria-hidden="true" className={className}>
            <Skeleton className="h-9 w-48" />
            <div className={`mt-4 grid gap-4 ${gridClassName}`}>
                {Array.from({ length: cards }, (_, index) => (
                    <CardSkeleton key={index} />
                ))}
            </div>
        </section>
    );
}
