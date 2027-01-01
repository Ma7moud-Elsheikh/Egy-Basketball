import { FilterForm } from "@/components/ui/filter-form";
import { Button } from "@/components/ui/button";
import { FilterSearch } from "@/components/ui/filter-search";
import { routes } from "@/lib/routes";

type NewsFiltersProps = {
    query?: string;
    /** Slug of the active category. It is kept in the URL when the search is submitted. */
    category?: string;
};

// Search bar: instant search via FilterForm, GET form without JS.
// The parent gives it a `key` built from the filters, so it resets after navigation.
export function NewsFilters({ query, category }: NewsFiltersProps) {
    return (
        <FilterForm
            action={routes.news}
            ariaLabel="البحث في الأخبار"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-2 sm:items-end"
        >
            {category ? <input type="hidden" name="category" value={category} /> : null}

            <FilterSearch
                id="news-filter-query"
                name="q"
                label="بحث في الأخبار"
                placeholder="عنوان الخبر أو كلمة منه"
                value={query}
            />

            <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">بحث</Button>
                <Button href={routes.news} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </FilterForm>
    );
}
