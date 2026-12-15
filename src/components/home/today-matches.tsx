import { MatchCard } from "@/components/matches/match-card";
import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/section-heading";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getTodayMatches } from "@/lib/data";
import { formatFullDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { getNow } from "@/lib/time";

export async function TodayMatches() {
    const [matches, now] = await Promise.all([getTodayMatches(), getNow()]);

    return (
        <section aria-labelledby="today-matches-title" className="mt-12">
            <SectionHeading id="today-matches-title" title="مباريات اليوم" href={routes.matches} />
            <p className="mt-1 text-sm text-ink-muted">{formatFullDate(now.toISOString())}</p>

            {matches.length === 0 ? (
                <EmptyState
                    className="mt-4"
                    title="لا توجد مباريات اليوم"
                    description="يمكنك متابعة المباريات القادمة من صفحة المباريات."
                    action={
                        <Button href={routes.matches} variant="secondary">
                            عرض كل المباريات
                        </Button>
                    }
                />
            ) : (
                <Stagger className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {matches.map((match) => (
                        // The date is the same for every card here, so it is hidden
                        <MatchCard key={match.id} match={match} showDate={false} />
                    ))}
                </Stagger>
            )}
        </section>
    );
}

/** Loading placeholder with the same structure as the section above. */
export function TodayMatchesSkeleton() {
    return (
        <section className="mt-12" aria-hidden="true">
            <Skeleton className="h-9 w-48" />
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <CardSkeleton />
                <CardSkeleton />
                <CardSkeleton />
            </div>
        </section>
    );
}
