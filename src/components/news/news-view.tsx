import Link from "next/link";
import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getNews, getNewsCategories } from "@/lib/data";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildHref } from "@/lib/url";
import { NewsCard } from "./news-card";
import { NewsFilters } from "./news-filters";

const PAGE_SIZE = 9;
// The data layer never returns more than 100 items per request.
const MAX_LIMIT = 90;

function chipClasses(active: boolean): string {
    return `inline-flex min-h-11 items-center rounded-chip px-5 font-medium transition-colors ${
        active ? "bg-brand text-navy-900" : "bg-white/10 text-ink hover:bg-white/15"
    }`;
}

// Content of the news page. It reads the URL, so the page wraps it in <Suspense>.
export async function NewsView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const params = await searchParams;

    const query = firstParam(params.q);
    const limit = intParam(firstParam(params.limit), PAGE_SIZE, 1, MAX_LIMIT);

    const categories = await getNewsCategories();
    // The category comes from the URL as a slug. An unknown slug is ignored.
    const category = categories.find((item) => item.slug === firstParam(params.category));

    const page = await getNews({ categoryId: category?.id, query }, { limit });

    const hasFilters = Boolean(query || category);
    const canLoadMore = page.nextCursor !== null && limit < MAX_LIMIT;

    return (
        <>
            <nav aria-label="تصنيفات الأخبار" className="mt-6 flex flex-wrap gap-2">
                <Link
                    href={buildHref(routes.news, { q: query })}
                    aria-current={category ? undefined : "page"}
                    className={chipClasses(!category)}
                >
                    الكل
                </Link>
                {categories.map((item) => {
                    const active = item.id === category?.id;

                    return (
                        <Link
                            key={item.id}
                            href={buildHref(routes.news, { category: item.slug, q: query })}
                            aria-current={active ? "page" : undefined}
                            className={chipClasses(active)}
                        >
                            {item.name}
                        </Link>
                    );
                })}
            </nav>

            <NewsFilters
                // A new key resets the field after every navigation
                key={`${query ?? ""}|${category?.slug ?? ""}`}
                query={query}
                category={category?.slug}
            />

            {page.items.length === 0 ? (
                <EmptyState
                    className="mt-8"
                    title={hasFilters ? "لا توجد أخبار مطابقة" : "لا توجد أخبار حالياً"}
                    description={
                        hasFilters
                            ? "جرّب كلمات بحث أخرى أو امسح الفلاتر لعرض كل الأخبار."
                            : "ستظهر الأخبار هنا فور نشرها."
                    }
                    action={
                        hasFilters ? (
                            <Button href={routes.news} variant="secondary">
                                مسح الفلاتر
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <Stagger className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {page.items.map((article) => (
                        <NewsCard key={article.id} article={article} />
                    ))}
                </Stagger>
            )}

            {canLoadMore ? (
                <div className="mt-10 flex justify-center">
                    <Button
                        href={buildHref(routes.news, {
                            category: category?.slug,
                            q: query,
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
export function NewsSkeleton() {
    return (
        <div aria-hidden="true">
            <div className="mt-6 flex gap-2">
                <Skeleton className="h-11 w-20" />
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
