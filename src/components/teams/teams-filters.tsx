import { FilterForm } from "@/components/ui/filter-form";
import { Button } from "@/components/ui/button";
import { FilterSearch } from "@/components/ui/filter-search";
import { FilterSelect, type FilterOption } from "@/components/ui/filter-select";
import { routes } from "@/lib/routes";

type TeamsFiltersProps = {
    query?: string;
    competition?: string;
    competitions: readonly FilterOption[];
};

// Filter bar: instant search/select via FilterForm, GET form without JS.
// The parent gives it a `key` built from the filters, so it resets after navigation.
export function TeamsFilters({ query, competition, competitions }: TeamsFiltersProps) {
    return (
        <FilterForm
            action={routes.teams}
            ariaLabel="فلاتر الفرق"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 lg:items-end"
        >
            <FilterSearch
                id="teams-filter-query"
                name="q"
                label="بحث بالاسم"
                placeholder="اسم الفريق أو النادي"
                value={query}
            />
            <FilterSelect
                id="teams-filter-competition"
                name="competition"
                label="البطولة"
                allLabel="كل البطولات"
                value={competition}
                options={competitions}
            />

            <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">بحث</Button>
                <Button href={routes.teams} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </FilterForm>
    );
}
