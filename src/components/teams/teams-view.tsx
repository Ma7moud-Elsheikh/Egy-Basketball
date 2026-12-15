import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getCompetitions, getTeams } from "@/lib/data";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { TeamCard } from "./team-card";
import { TeamsFilters } from "./teams-filters";

const PAGE_SIZE = 24;
// The data layer never returns more than 100 items per request.
const MAX_LIMIT = 96;

/** Builds a /teams link that keeps the search and the competition filter. */
function buildTeamsHref(query?: string, competition?: string, limit?: number): string {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (competition) params.set("competition", competition);
    if (limit) params.set("limit", String(limit));

    const search = params.toString();
    return search ? `${routes.teams}?${search}` : routes.teams;
}

// Content of the teams page. It reads the URL, so the page wraps it in <Suspense>.
export async function TeamsView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const params = await searchParams;

    const query = firstParam(params.q);
    const competition = firstParam(params.competition);
    const limit = intParam(firstParam(params.limit), PAGE_SIZE, 1, MAX_LIMIT);

    const [page, competitions] = await Promise.all([
        getTeams({ query, competitionId: competition }, { limit }),
        getCompetitions(),
    ]);

    const hasFilters = Boolean(query || competition);
    const canLoadMore = page.nextCursor !== null && limit < MAX_LIMIT;

    return (
        <>
            <TeamsFilters
                // A new key resets the fields after every navigation
                key={`${query ?? ""}|${competition ?? ""}`}
                query={query}
                competition={competition}
                competitions={competitions.map((item) => ({ value: item.id, label: item.name }))}
            />

            {page.items.length === 0 ? (
                <EmptyState
                    className="mt-8"
                    title={hasFilters ? "لا توجد فرق مطابقة" : "لا توجد فرق حالياً"}
                    description={
                        hasFilters
                            ? "جرّب كلمات بحث أخرى أو امسح الفلاتر لعرض كل الفرق."
                            : "ستظهر الفرق هنا فور الإعلان عنها."
                    }
                    action={
                        hasFilters ? (
                            <Button href={routes.teams} variant="secondary">
                                مسح الفلاتر
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <Stagger
                    as="ul"
                    className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                >
                    {page.items.map((team) => (
                        <li key={team.id}>
                            <TeamCard team={team} />
                        </li>
                    ))}
                </Stagger>
            )}

            {canLoadMore ? (
                <div className="mt-10 flex justify-center">
                    <Button
                        href={buildTeamsHref(query, competition, Math.min(limit + PAGE_SIZE, MAX_LIMIT))}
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
export function TeamsSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="mt-6 h-28 w-full" />
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <CardSkeleton lines={1} />
                <CardSkeleton lines={1} />
                <CardSkeleton lines={1} />
            </div>
        </div>
    );
}
