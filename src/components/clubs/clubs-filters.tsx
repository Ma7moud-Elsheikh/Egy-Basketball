import { FilterForm } from "@/components/ui/filter-form";
import { Button } from "@/components/ui/button";
import { FilterSearch } from "@/components/ui/filter-search";
import { FilterSelect, type FilterOption } from "@/components/ui/filter-select";
import { routes } from "@/lib/routes";

type ClubsFiltersProps = {
    query?: string;
    governorate?: string;
    governorates: readonly FilterOption[];
};

// Filter bar: instant search/select via FilterForm, GET form without JS.
// The parent gives it a `key` built from the filters, so it resets after navigation.
export function ClubsFilters({ query, governorate, governorates }: ClubsFiltersProps) {
    return (
        <FilterForm
            action={routes.clubs}
            ariaLabel="فلاتر الأندية"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 lg:items-end"
        >
            <FilterSearch
                id="clubs-filter-query"
                name="q"
                label="بحث بالاسم"
                placeholder="اسم النادي أو المدينة"
                value={query}
            />
            <FilterSelect
                id="clubs-filter-governorate"
                name="governorate"
                label="المحافظة / المنطقة"
                allLabel="كل المناطق"
                value={governorate}
                options={governorates}
            />

            <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">بحث</Button>
                <Button href={routes.clubs} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </FilterForm>
    );
}
