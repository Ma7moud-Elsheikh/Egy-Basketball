import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { PaginationNav } from "@/components/ui/pagination-nav";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getCompetitionsForFilter, getTeams } from "@/lib/data";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { competitionFilterOptions } from "@/lib/labels";
import { routes } from "@/lib/routes";
import { TeamCard } from "./team-card";
import { TeamsFilters } from "./teams-filters";

const PAGE_SIZE = 24;

/** Builds a /teams link that keeps the search and the competition filter. */
function buildTeamsHref(query?: string, competition?: string, page?: number): string {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (competition) params.set("competition", competition);
    if (page && page > 1) params.set("page", String(page));

    const search = params.toString();
    return search ? `${routes.teams}?${search}` : routes.teams;
}

// Content of the teams page. It reads the URL, so the page wraps it in <Suspense>.
export async function TeamsView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const params = await searchParams;

    const query = firstParam(params.q);
    const competition = firstParam(params.competition);
    const pageNumber = intParam(firstParam(params.page), 1, 1, 1000);

    const [page, competitions] = await Promise.all([
        getTeams(
            { query, competitionId: competition },
            { limit: PAGE_SIZE, cursor: String((pageNumber - 1) * PAGE_SIZE) },
        ),
        // Dashboard-added competitions are selectable even with no content yet.
        getCompetitionsForFilter(),
    ]);

    const hasFilters = Boolean(query || competition);

    return (
        <>
            <TeamsFilters
                // A new key resets the fields after every navigation
                key={`${query ?? ""}|${competition ?? ""}`}
                query={query}
                competition={competition}
                competitions={competitionFilterOptions(competitions)}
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
                <Stagger as="ul" className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {page.items.map((team) => (
                        <li key={team.id}>
                            <TeamCard team={team} />
                        </li>
                    ))}
                </Stagger>
            )}

            <PaginationNav
                page={pageNumber}
                hasNext={page.nextCursor !== null}
                hrefForPage={(target) => buildTeamsHref(query, competition, target)}
                label="صفحات الفرق"
            />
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
