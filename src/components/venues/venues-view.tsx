import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getAllVenues, getDataAvailability } from "@/lib/data";
import { dedupeVenues } from "@/lib/data/dedupe";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildHref } from "@/lib/url";
import { VenueCard } from "./venue-card";
import { VenuesFilters } from "./venues-filters";

const PAGE_SIZE = 24;
// 108 venues in the imported data: the load-more ceiling must stay above
// the real total, or the last venues can never be reached (the old 96 cap
// hid 12 of them). getAllVenues has no page cap; this only bounds the URL.
const MAX_LIMIT = 240;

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
    const limit = intParam(firstParam(params.limit), PAGE_SIZE, 1, MAX_LIMIT);

    const [matching, everything] = await Promise.all([
        getAllVenues({ query, governorateId: governorate }),
        getAllVenues(),
    ]);
    const deduped = dedupeVenues(matching);
    const page = { items: deduped.slice(0, limit) };

    // Filter options come from ALL venues, so they do not disappear after filtering
    const governorateCounts = new Map<string, { name: string; count: number }>();
    for (const venue of everything) {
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
    const canLoadMore = deduped.length > limit && limit < MAX_LIMIT;

    return (
        <>
            <VenuesFilters
                // A new key resets the fields after every navigation
                key={`${query ?? ""}|${governorate ?? ""}`}
                query={query}
                governorate={governorate}
                governorates={governorates}
            />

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

            {canLoadMore ? (
                <div className="mt-10 flex justify-center">
                    <Button
                        href={buildHref(routes.venues, {
                            q: query,
                            governorate,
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
