import { Button } from "./button";

type PaginationNavProps = {
    /** 1-based current page. */
    page: number;
    /** True when another page exists after this one. */
    hasNext: boolean;
    /** Builds the link for a page number, keeping the current filters. */
    hrefForPage: (page: number) => string;
    label: string;
    /** Total page count, when the list knows its full size («الصفحة X من Y»). */
    totalPages?: number;
};

// Previous/next navigation for long lists. Real pages (not a growing
// "load more" limit), so every item stays reachable at imported-data volume
// without ever rendering thousands of cards at once.
export function PaginationNav({
    page,
    hasNext,
    hrefForPage,
    label,
    totalPages,
}: PaginationNavProps) {
    if (page <= 1 && !hasNext) return null;

    return (
        <nav
            aria-label={label}
            className="mt-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-2"
        >
            {page > 1 ? (
                <Button href={hrefForPage(page - 1)} variant="secondary" scroll={false}>
                    السابق
                </Button>
            ) : null}
            <span
                className="whitespace-nowrap px-1 text-sm tabular-nums text-ink-muted"
                aria-current="page"
            >
                {totalPages !== undefined && totalPages > 0
                    ? `الصفحة ${page} من ${totalPages}`
                    : `صفحة ${page}`}
            </span>
            {hasNext ? (
                <Button href={hrefForPage(page + 1)} variant="secondary" scroll={false}>
                    التالي
                </Button>
            ) : null}
        </nav>
    );
}
