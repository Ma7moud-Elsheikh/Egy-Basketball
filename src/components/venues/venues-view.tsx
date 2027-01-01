import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { PaginationNav } from "@/components/ui/pagination-nav";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getAllVenues, getDataAvailability } from "@/lib/data";
import { dedupeVenues } from "@/lib/data/dedupe";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildHref } from "@/lib/url";
import { VenueCard } from "./venue-card";
import { VenuesFilters } from "./venues-filters";

const PAGE_SIZE = 24;

// Content of the venues page. It reads the URL, so the page wraps it in <Suspense>.
export async function VenuesView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    // Only a dataset with no venue records at all shows the empty state;
    // the imported data has 108 venues and lists them all below.
    if (!(await getDataAvailability()).hasVenues) {
        return (
            <EmptyState
                className="mt-8"
                title="بيانات الملاعب غير متاحة بعد"
                description="يظهر اسم الملعب مع كل مباراة كما هو منشور، وستظهر صفحات الملاعب وخرائطها فور توفر بياناتها."
            />
        );
    }

    const params = await searchParams;

    const query = firstParam(params.q);
    const governorate = firstParam(params.governorate);
    // Real pages (?page=), like every other list. A legacy ?limit= link
    // (the old «عرض المزيد») lands on the page that held that many items.
    const legacyLimit = intParam(firstParam(params.limit), 0, 0, 100_000);
    const pageNumber = intParam(
        firstParam(params.page),
        legacyLimit > PAGE_SIZE ? Math.ceil(legacyLimit / PAGE_SIZE) : 1,
        1,
        1000,
    );

    const [matching, everything] = await Promise.all([
        getAllVenues({ query, governorateId: governorate }),
        getAllVenues(),
    ]);
    const deduped = dedupeVenues(matching);
    const page = {
        items: deduped.slice((pageNumber - 1) * PAGE_SIZE, pageNumber * PAGE_SIZE),
        total: deduped.length,
    };

    // Filter options and the summary come from ALL displayed venues (the
    // same de-duplicated list the cards show), so the counts sum to the
    // displayed total and every governorate in the data is named — never
    // a hard-coded «القاهرة والإسكندرية فقط».
    const displayedEverything = dedupeVenues(everything);
    const governorateCounts = new Map<string, { name: string; count: number }>();
    for (const venue of displayedEverything) {
        const entry = governorateCounts.get(venue.governorate.id) ?? {
            name: venue.governorate.name,
            count: 0,
        };
        entry.count += 1;
        governorateCounts.set(venue.governorate.id, entry);
    }
    const governorates = [...governorateCounts.entries()]
        .map(([value, entry]) => ({ value, label: `${entry.name} (${entry.count})` }))
        .sort((a, b) => a.label.localeCompare(b.label, "ar"));

    const hasFilters = Boolean(query || governorate);
    const distribution = [...governorateCounts.values()].sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name, "ar"),
    );

    return (
        <>
            <VenuesFilters
                // A new key resets the fields after every navigation
                key={`${query ?? ""}|${governorate ?? ""}`}
                query={query}
                governorate={governorate}
                governorates={governorates}
            />

            {displayedEverything.length > 0 ? (
                <p className="mt-4 text-sm text-ink-muted">
                    {displayedEverything.length} ملعبًا معروضًا في{" "}
                    {distribution.map((entry) => `${entry.name} (${entry.count})`).join("، ")}.
                </p>
            ) : null}

            {page.items.length === 0 ? (
                <EmptyState
                    className="mt-8"
                    title={hasFilters ? "لا توجد ملاعب مطابقة" : "لا توجد ملاعب حالياً"}
                    description={
                        hasFilters
                            ? "جرّب كلمات بحث أخرى أو امسح الفلاتر لعرض كل الملاعب."
                            : "ستظهر الملاعب هنا فور إضافتها."
                    }
                    action={
                        hasFilters ? (
                            <Button href={routes.venues} variant="secondary">
                                مسح الفلاتر
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <Stagger as="ul" className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {page.items.map((venue) => (
                        <li key={venue.id}>
                            <VenueCard venue={venue} />
                        </li>
                    ))}
                </Stagger>
            )}

            <PaginationNav
                page={pageNumber}
                totalPages={Math.ceil(page.total / PAGE_SIZE)}
                hasNext={pageNumber * PAGE_SIZE < page.total}
                hrefForPage={(target) =>
                    buildHref(routes.venues, {
                        q: query,
                        governorate,
                        page: target > 1 ? target : undefined,
                    })
                }
                label="صفحات الملاعب"
            />
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function VenuesSkeleton() {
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
