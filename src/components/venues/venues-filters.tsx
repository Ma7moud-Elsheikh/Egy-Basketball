import { FilterForm } from "@/components/ui/filter-form";
import { Button } from "@/components/ui/button";
import { FilterSearch } from "@/components/ui/filter-search";
import { FilterSelect, type FilterOption } from "@/components/ui/filter-select";
import { routes } from "@/lib/routes";

type VenuesFiltersProps = {
    query?: string;
    governorate?: string;
    governorates: readonly FilterOption[];
};

// Filter bar: instant search/select via FilterForm, GET form without JS.
// The parent gives it a `key` built from the filters, so it resets after navigation.
export function VenuesFilters({ query, governorate, governorates }: VenuesFiltersProps) {
    return (
        <FilterForm
            action={routes.venues}
            ariaLabel="فلاتر الملاعب"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 lg:items-end"
        >
            <FilterSearch
                id="venues-filter-query"
                name="q"
                label="بحث"
                placeholder="اسم الملعب أو العنوان أو المنطقة"
                value={query}
            />
            <FilterSelect
                id="venues-filter-governorate"
                name="governorate"
                label="المحافظة"
                allLabel="كل المحافظات"
                value={governorate}
                options={governorates}
            />

            <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">بحث</Button>
                <Button href={routes.venues} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </FilterForm>
    );
}
