import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { getCoaches, getDataAvailability, getTeamFilterOptions } from "@/lib/data";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildHref } from "@/lib/url";
import { CoachList } from "./coach-list";
import { CoachesFilters } from "./coaches-filters";

const PAGE_SIZE = 24;
// The data layer never returns more than 100 items per request.
const MAX_LIMIT = 96;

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
    const limit = intParam(firstParam(params.limit), PAGE_SIZE, 1, MAX_LIMIT);

    const [page, teamOptions] = await Promise.all([
        getCoaches({ query, teamId: team }, { limit }),
        // Complete list of teams with coaches (was first 100 only).
        getTeamFilterOptions("coaches"),
    ]);

    const hasFilters = Boolean(query || team);
    const canLoadMore = page.nextCursor !== null && limit < MAX_LIMIT;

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

            {canLoadMore ? (
                <div className="mt-10 flex justify-center">
                    <Button
                        href={buildHref(routes.coaches, {
                            q: query,
                            team,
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
export function CoachesSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="mt-6 h-28 w-full" />
            <Skeleton className="mt-8 h-64 w-full rounded-card" />
        </div>
    );
}
