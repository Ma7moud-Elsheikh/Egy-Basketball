import Link from "next/link";
import { MatchCard } from "@/components/matches/match-card";
import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import {
    getCompetitions,
    getMatches,
    getTeams,
    getVenues,
} from "@/lib/data";
import { formatFullDate } from "@/lib/format";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { getCairoDateKey, getNow } from "@/lib/time";
import type { MatchFilters, MatchView } from "@/types";
import { MatchesFilters } from "./matches-filters";
import { buildMatchesHref, MATCH_TABS, parseTab, type MatchesTab } from "./matches-tabs";

const PAGE_SIZE = 12;
// The data layer never returns more than 100 items per request.
const MAX_LIMIT = 96;

/** Query that defines each tab. `today` is a Cairo calendar day, "YYYY-MM-DD". */
function getTabFilters(tab: MatchesTab, today: string): MatchFilters {
    switch (tab) {
        case "today":
            return { date: today };
        case "upcoming":
            // Postponed and cancelled matches stay visible so fans know what happened to them.
            return { from: today, status: ["scheduled", "postponed", "cancelled"] };
        case "results":
            return { status: ["finished", "forfeit", "awarded", "appeal_pending"], order: "desc" };
    }
}

const emptyMessages: Record<MatchesTab, { title: string; description: string }> = {
    today: {
        title: "لا توجد مباريات اليوم",
        description: "يمكنك متابعة المباريات القادمة من تصنيف القادمة.",
    },
    upcoming: {
        title: "لا توجد مباريات قادمة",
        description: "سيتم إضافة المباريات الجديدة هنا فور الإعلان عنها.",
    },
    results: {
        title: "لا توجد نتائج بعد",
        description: "ستظهر النتائج هنا بعد انتهاء المباريات.",
    },
};

type DayGroup = { key: string; label: string; matches: MatchView[] };

/** Groups matches by Cairo calendar day, keeping the order of the list. */
function groupByDay(matches: readonly MatchView[]): DayGroup[] {
    const groups: DayGroup[] = [];

    for (const match of matches) {
        const key = getCairoDateKey(match.startsAt);
        const last = groups[groups.length - 1];

        if (last && last.key === key) {
            last.matches.push(match);
        } else {
            groups.push({ key, label: formatFullDate(match.startsAt), matches: [match] });
        }
    }

    return groups;
}

type MatchesViewProps = {
    searchParams: Promise<SearchParams>;
};

// Content of the matches page. It reads the URL and data, so the page wraps it in <Suspense>.
export async function MatchesView({ searchParams }: MatchesViewProps) {
    const params = await searchParams;

    const tab = parseTab(firstParam(params.tab));
    const competition = firstParam(params.competition);
    const team = firstParam(params.team);
    const venue = firstParam(params.venue);
    const limit = intParam(firstParam(params.limit), PAGE_SIZE, 1, MAX_LIMIT);

    const today = getCairoDateKey(await getNow());

    const [page, competitions, teamsPage, venuesPage] = await Promise.all([
        getMatches(
            {
                ...getTabFilters(tab, today),
                competitionId: competition,
                teamId: team,
                venueId: venue,
            },
            { limit },
        ),
        getCompetitions(),
        getTeams({}, { limit: 100 }),
        getVenues({}, { limit: 100 }),
    ]);

    const groups = groupByDay(page.items);
    const hasFilters = Boolean(competition || team || venue);
    const canLoadMore = page.nextCursor !== null && limit < MAX_LIMIT;

    return (
        <>
            <nav aria-label="تصنيف المباريات" className="mt-6 flex flex-wrap gap-2">
                {MATCH_TABS.map((item) => {
                    const active = item.id === tab;

                    return (
                        <Link
                            key={item.id}
                            href={buildMatchesHref({ tab: item.id, competition, team, venue })}
                            aria-current={active ? "page" : undefined}
                            className={`inline-flex min-h-11 items-center rounded-chip px-5 font-medium transition-colors ${
                                active
                                    ? "bg-brand text-navy-900"
                                    : "bg-white/10 text-ink hover:bg-white/15"
                            }`}
                        >
                            {item.label}
                        </Link>
                    );
                })}
            </nav>

            <MatchesFilters
                // A new key resets the selects after every navigation
                key={`${competition ?? ""}|${team ?? ""}|${venue ?? ""}`}
                tab={tab}
                competition={competition}
                team={team}
                venue={venue}
                competitions={competitions.map((item) => ({ value: item.id, label: item.name }))}
                teams={teamsPage.items.map((item) => ({ value: item.id, label: item.name }))}
                venues={venuesPage.items.map((item) => ({ value: item.id, label: item.name }))}
            />

            {groups.length === 0 ? (
                <EmptyState
                    className="mt-8"
                    title={hasFilters ? "لا توجد مباريات مطابقة" : emptyMessages[tab].title}
                    description={
                        hasFilters
                            ? "جرّب تغيير الفلاتر أو مسحها لعرض كل المباريات."
                            : emptyMessages[tab].description
                    }
                    action={
                        hasFilters ? (
                            <Button href={buildMatchesHref({ tab })} variant="secondary">
                                مسح الفلاتر
                            </Button>
                        ) : tab === "today" ? (
                            <Button
                                href={buildMatchesHref({ tab: "upcoming" })}
                                variant="secondary"
                            >
                                عرض المباريات القادمة
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <div className="mt-8 flex flex-col gap-10">
                    {groups.map((group) => (
                        <section key={group.key} aria-labelledby={`day-${group.key}`}>
                            <h2 id={`day-${group.key}`} className="text-xl font-bold">
                                {group.label}
                            </h2>
                            <Stagger className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                                {group.matches.map((match) => (
                                    // The date is in the heading above, so the card skips it
                                    <MatchCard key={match.id} match={match} showDate={false} />
                                ))}
                            </Stagger>
                        </section>
                    ))}
                </div>
            )}

            {canLoadMore ? (
                <div className="mt-10 flex justify-center">
                    <Button
                        href={buildMatchesHref({
                            tab,
                            competition,
                            team,
                            venue,
                            limit: Math.min(limit + PAGE_SIZE, MAX_LIMIT),
                        })}
                        variant="secondary"
                        scroll={false}
                    >
                        عرض المزيد
                    </Button>
                </div>
            ) : null}
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function MatchesSkeleton() {
    return (
        <div aria-hidden="true" className="mt-6">
            <div className="flex gap-2">
                <Skeleton className="h-11 w-24" />
                <Skeleton className="h-11 w-24" />
                <Skeleton className="h-11 w-24" />
            </div>
            <Skeleton className="mt-6 h-28 w-full" />
            <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <CardSkeleton />
                <CardSkeleton />
                <CardSkeleton />
            </div>
        </div>
    );
}
