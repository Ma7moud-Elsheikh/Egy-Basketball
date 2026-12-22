import { MatchCard } from "@/components/matches/match-card";
import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/section-heading";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getRecentResults, getTodayMatches } from "@/lib/data";
import { ShareButton } from "@/components/share/share-button";
import { formatFullDate, formatMatchTime } from "@/lib/format";
import { routes } from "@/lib/routes";
import { getNow } from "@/lib/time";

const HOME_MATCH_LIMIT = 6;

// Today's matches from the actual data dates. A busy day can have dozens of
// matches, so the home page shows the first few and links to the full list.
// When today has no matches (for example between rounds, or when viewing
// the demo after the data snapshot), the latest recorded results take the
// section instead of an empty box.
export async function TodayMatches() {
    const [todayMatches, now] = await Promise.all([
        getTodayMatches(HOME_MATCH_LIMIT),
        getNow(),
    ]);
    const showingResults = todayMatches.length === 0;
    const matches = showingResults
        ? await getRecentResults(HOME_MATCH_LIMIT)
        : todayMatches;

    return (
        <section aria-labelledby="today-matches-title" className="mt-12">
            <SectionHeading
                id="today-matches-title"
                title={showingResults ? "أحدث النتائج" : "مباريات اليوم"}
                href={routes.matches}
                linkLabel="كل المباريات"
            />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-muted">
                    {showingResults
                        ? "آخر النتائج المسجلة في البيانات"
                        : formatFullDate(now.toISOString())}
                </p>
                {matches.length > 0 ? (
                    <ShareButton
                        payload={{
                            kind: "today",
                            dateLabel: showingResults
                                ? "أحدث النتائج"
                                : formatFullDate(now.toISOString()),
                            matches: matches.map((match) => ({
                                homeName: match.homeTeam.name,
                                awayName: match.awayTeam.name,
                                label:
                                    match.homeScore !== null && match.awayScore !== null
                                        ? `${match.homeScore} - ${match.awayScore}`
                                        : match.startsAtIsDateOnly
                                          ? "الوقت يُعلن لاحقًا"
                                          : formatMatchTime(match.startsAt),
                            })),
                        }}
                        shareText={
                            showingResults
                                ? "أحدث نتائج كرة السلة المصرية — Egy Basketball"
                                : "مباريات اليوم في كرة السلة المصرية — Egy Basketball"
                        }
                    />
                ) : null}
            </div>

            {matches.length === 0 ? (
                <EmptyState
                    className="mt-4"
                    title="لا توجد مباريات حالياً"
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
                        <MatchCard
                            key={match.id}
                            match={match}
                            showDate={showingResults}
                        />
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
