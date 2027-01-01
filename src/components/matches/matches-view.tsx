import Link from "next/link";
import { MatchCard } from "@/components/matches/match-card";
import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { PaginationNav } from "@/components/ui/pagination-nav";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getAllVenues, getCompetitions, getMatches, upcomingMatchFilters } from "@/lib/data";
import { formatFullDate } from "@/lib/format";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { getCairoDateKey, getNow } from "@/lib/time";
import { competitionFilterOptions, matchStatusLabels } from "@/lib/labels";
import { venueDisplayKey } from "@/lib/data/dedupe";
import type { CompetitionScope, Gender, MatchFilters, MatchStatus, MatchView } from "@/types";
import { MatchesFilters } from "./matches-filters";
import { buildMatchesHref, MATCH_TABS, parseTab, type MatchesTab } from "./matches-tabs";

const PAGE_SIZE = 12;

/** Query that defines each tab. `today` is a Cairo calendar day, "YYYY-MM-DD". */
function getTabFilters(tab: MatchesTab, today: string): MatchFilters {
    switch (tab) {
        case "today":
            return { date: today };
        case "upcoming":
            // Canonical «القادمة» definition shared by every section.
            return upcomingMatchFilters(today);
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

    const byKey = new Map<string, DayGroup>();
    for (const match of matches) {
        const key = getCairoDateKey(match.startsAt);
        const existing = byKey.get(key);
        if (existing) {
            existing.matches.push(match);
        } else {
            const group = { key, label: formatFullDate(match.startsAt), matches: [match] };
            byKey.set(key, group);
            groups.push(group);
        }
    }
    // A day heading never renders without its matches under it.
    return groups.filter((group) => group.matches.length > 0);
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
    const query = firstParam(params.q);
    const genderParam = firstParam(params.gender);
    const gender: Gender | undefined =
        genderParam === "male" || genderParam === "female" ? genderParam : undefined;
    const scopeParam = firstParam(params.scope);
    const scope: CompetitionScope | undefined =
        scopeParam === "regional" || scopeParam === "national" || scopeParam === "international"
            ? scopeParam
            : undefined;
    const age = firstParam(params.age);
    const statusParam = firstParam(params.status);
    const tabStatuses = getTabFilters(tab, "9999-12-31").status;
    const status: MatchStatus | undefined =
        statusParam && (!tabStatuses || tabStatuses.includes(statusParam as MatchStatus))
            ? (statusParam as MatchStatus)
            : undefined;
    const pageNumber = intParam(firstParam(params.page), 1, 1, 1000);

    const today = getCairoDateKey(await getNow());

    const [page, competitions, allVenues] = await Promise.all([
        getMatches(
            {
                ...getTabFilters(tab, today),
                ...(status ? { status: [status] } : {}),
                competitionId: competition,
                teamId: team,
                venueId: venue,
                query,
                gender,
                scope,
                ageGroupCode: age,
            },
            { limit: PAGE_SIZE, cursor: String((pageNumber - 1) * PAGE_SIZE) },
        ),
        getCompetitions(),
        // All 108 venues, not a 100-item page: every venue must be selectable.
        getAllVenues(),
    ]);

    const groups = groupByDay(page.items);
    const hasFilters = Boolean(
        competition || team || venue || query || gender || scope || age || status,
    );
    const ageGroups = [
        { value: "senior", label: "كبار" },
        ...[
            ...new Map(
                competitions
                    .filter((item) => item.ageGroup)
                    .map((item) => [item.ageGroup!.code, item.ageGroup!.label]),
            ).entries(),
        ]
            .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
            .map(([value, label]) => ({ value, label })),
    ];
    const statusOptions = (tabStatuses ?? (Object.keys(matchStatusLabels) as MatchStatus[])).map(
        (value) => ({ value, label: matchStatusLabels[value] }),
    );
    const filterQuery = { competition, team, venue, query, gender, scope, age, status };

    return (
        <>
            <nav aria-label="تصنيف المباريات" className="mt-6 flex flex-wrap gap-2">
                {MATCH_TABS.map((item) => {
                    const active = item.id === tab;

                    return (
                        <Link
                            key={item.id}
                            href={buildMatchesHref({
                                tab: item.id,
                                ...filterQuery,
                                status: undefined,
                            })}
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
                // A new key resets the fields after every navigation
                key={`${tab}|${competition ?? ""}|${query ?? ""}|${venue ?? ""}|${gender ?? ""}|${scope ?? ""}|${age ?? ""}|${status ?? ""}`}
                tab={tab}
                competition={competition}
                query={query}
                venue={venue}
                gender={gender}
                scope={scope}
                age={age}
                status={status}
                competitions={competitionFilterOptions(competitions)}
                venues={[
                    ...new Map(
                        allVenues.map((item) => [venueDisplayKey(item.name), item] as const),
                    ).values(),
                ]
                    .map((item) => ({
                        value: item.id,
                        label: item.name.replace(/\s*\([^)]*\)\s*/g, " ").trim(),
                    }))
                    .sort((a, b) => a.label.localeCompare(b.label, "ar"))}
                ageGroups={ageGroups}
                statuses={statusOptions}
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

            <PaginationNav
                page={pageNumber}
                hasNext={page.nextCursor !== null}
                hrefForPage={(target) => buildMatchesHref({ tab, ...filterQuery, page: target })}
                label="صفحات المباريات"
            />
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
