import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { PaginationNav } from "@/components/ui/pagination-nav";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getClubs, getGovernorates } from "@/lib/data";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { ClubCard } from "./club-card";
import { ClubsFilters } from "./clubs-filters";

const PAGE_SIZE = 24;

/** Builds a /clubs link that keeps the search and the governorate filter. */
function buildClubsHref(query?: string, governorate?: string, page?: number): string {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (governorate) params.set("governorate", governorate);
    if (page && page > 1) params.set("page", String(page));

    const search = params.toString();
    return search ? `${routes.clubs}?${search}` : routes.clubs;
}

// Content of the clubs page. It reads the URL, so the page wraps it in <Suspense>.
// The imported dataset has 444 clubs, so the list is always paginated (24 per page).
export async function ClubsView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const params = await searchParams;

    const query = firstParam(params.q);
    const pageNumber = intParam(firstParam(params.page), 1, 1, 1000);

    const governorates = await getGovernorates();
    // An unknown governorate id in the URL is ignored instead of filtering to nothing,
    // so the select and the results never disagree.
    const requestedGovernorate = firstParam(params.governorate);
    const governorate = governorates.some((item) => item.id === requestedGovernorate)
        ? requestedGovernorate
        : undefined;

    const page = await getClubs(
        { query, governorateId: governorate },
        { limit: PAGE_SIZE, cursor: String((pageNumber - 1) * PAGE_SIZE) },
    );

    const hasFilters = Boolean(query || governorate);

    return (
        <>
            <ClubsFilters
                // A new key resets the fields after every navigation
                key={`${query ?? ""}|${governorate ?? ""}`}
                query={query}
                governorate={governorate}
                governorates={governorates.map((item) => ({ value: item.id, label: item.name }))}
            />

            {page.items.length === 0 ? (
                <EmptyState
                    className="mt-8"
                    title={hasFilters ? "لا توجد أندية مطابقة" : "لا توجد أندية حالياً"}
                    description={
                        hasFilters
                            ? "جرّب كلمات بحث أخرى أو امسح الفلاتر لعرض كل الأندية."
                            : "ستظهر الأندية هنا فور إضافتها."
                    }
                    action={
                        hasFilters ? (
                            <Button href={routes.clubs} variant="secondary">
                                مسح الفلاتر
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <Stagger as="ul" className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {page.items.map((club) => (
                        <li key={club.id}>
                            <ClubCard club={club} />
                        </li>
                    ))}
                </Stagger>
            )}

            <PaginationNav
                page={pageNumber}
                hasNext={page.nextCursor !== null}
                hrefForPage={(target) => buildClubsHref(query, governorate, target)}
                label="صفحات الأندية"
            />
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function ClubsSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="mt-6 h-28 w-full" />
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <CardSkeleton lines={2} />
                <CardSkeleton lines={2} />
                <CardSkeleton lines={2} />
            </div>
        </div>
    );
}
