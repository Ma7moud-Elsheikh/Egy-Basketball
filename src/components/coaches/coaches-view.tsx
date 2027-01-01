import { Button } from "@/components/ui/button";
import { PaginationNav } from "@/components/ui/pagination-nav";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { getCoaches, getDataAvailability, getTeamFilterOptions } from "@/lib/data";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildHref } from "@/lib/url";
import { CoachList } from "./coach-list";
import { CoachesFilters } from "./coaches-filters";

const PAGE_SIZE = 24;

// Content of the coaches page. It reads the URL, so the page wraps it in <Suspense>.
export async function CoachesView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    if (!(await getDataAvailability()).hasCoaches) {
        return (
            <EmptyState
                className="mt-8"
                title="بيانات المدربين غير متاحة بعد"
                description="لم يتم استيراد بيانات الأجهزة الفنية في هذه النسخة. ستظهر هنا فور توفرها."
            />
        );
    }

    const params = await searchParams;

    const query = firstParam(params.q);
    const team = firstParam(params.team);
    // Real pages (?page=), like every other list. A legacy ?limit= link
    // (the old «عرض المزيد») lands on the page that held that many items.
    const legacyLimit = intParam(firstParam(params.limit), 0, 0, 100_000);
    const pageNumber = intParam(
        firstParam(params.page),
        legacyLimit > PAGE_SIZE ? Math.ceil(legacyLimit / PAGE_SIZE) : 1,
        1,
        1000,
    );

    const [page, teamOptions] = await Promise.all([
        getCoaches(
            { query, teamId: team },
            { limit: PAGE_SIZE, cursor: String((pageNumber - 1) * PAGE_SIZE) },
        ),
        // Complete list of teams with coaches (was first 100 only).
        getTeamFilterOptions("coaches"),
    ]);

    const hasFilters = Boolean(query || team);

    return (
        <>
            <CoachesFilters
                // A new key resets the fields after every navigation
                key={`${query ?? ""}|${team ?? ""}`}
                query={query}
                team={team}
                teams={teamOptions}
            />

            {page.items.length === 0 ? (
                <EmptyState
                    className="mt-8"
                    title={hasFilters ? "لا توجد نتائج مطابقة" : "لا يوجد مدربون حالياً"}
                    description={
                        hasFilters
                            ? "جرّب كلمات بحث أخرى أو امسح الفلاتر لعرض كل المدربين."
                            : "ستظهر أسماء المدربين هنا فور الإعلان عنها."
                    }
                    action={
                        hasFilters ? (
                            <Button href={routes.coaches} variant="secondary">
                                مسح الفلاتر
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <div className="mt-8">
                    <CoachList coaches={page.items} showTeam />
                </div>
            )}

            <PaginationNav
                page={pageNumber}
                totalPages={Math.ceil(page.total / PAGE_SIZE)}
                hasNext={page.nextCursor !== null}
                hrefForPage={(target) =>
                    buildHref(routes.coaches, {
                        q: query,
                        team,
                        page: target > 1 ? target : undefined,
                    })
                }
                label="صفحات المدربين"
            />
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function CoachesSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="mt-6 h-28 w-full" />
            <Skeleton className="mt-8 h-64 w-full rounded-card" />
        </div>
    );
}
