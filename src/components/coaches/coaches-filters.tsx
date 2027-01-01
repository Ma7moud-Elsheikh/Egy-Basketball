import { FilterForm } from "@/components/ui/filter-form";
import { Button } from "@/components/ui/button";
import { FilterSearch } from "@/components/ui/filter-search";
import { FilterSelect, type FilterOption } from "@/components/ui/filter-select";
import { routes } from "@/lib/routes";

type CoachesFiltersProps = {
    query?: string;
    team?: string;
    teams: readonly FilterOption[];
};

// Filter bar: instant search/select via FilterForm, GET form without JS.
// The parent gives it a `key` built from the filters, so it resets after navigation.
export function CoachesFilters({ query, team, teams }: CoachesFiltersProps) {
    return (
        <FilterForm
            action={routes.coaches}
            ariaLabel="فلاتر المدربين"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 lg:items-end"
        >
            <FilterSearch
                id="coaches-filter-query"
                name="q"
                label="بحث بالاسم"
                placeholder="اسم المدرب أو الفريق"
                value={query}
            />
            <FilterSelect
                id="coaches-filter-team"
                name="team"
                label="الفريق"
                allLabel="كل الفرق"
                value={team}
                options={teams}
            />

            <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">بحث</Button>
                <Button href={routes.coaches} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </FilterForm>
    );
}
