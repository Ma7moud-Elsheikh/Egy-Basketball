import { FilterForm } from "@/components/ui/filter-form";
import { Button } from "@/components/ui/button";
import { FilterSearch } from "@/components/ui/filter-search";
import { FilterSelect, type FilterOption } from "@/components/ui/filter-select";
import { routes } from "@/lib/routes";

type PlayersFiltersProps = {
    query?: string;
    team?: string;
    position?: string;
    teams: readonly FilterOption[];
    positions: readonly FilterOption[];
};

// Filter bar: instant search/select via FilterForm, GET form without JS.
// The parent gives it a `key` built from the filters, so it resets after navigation.
export function PlayersFilters({ query, team, position, teams, positions }: PlayersFiltersProps) {
    return (
        <FilterForm
            action={routes.players}
            ariaLabel="فلاتر اللاعبين"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
            <FilterSearch
                id="players-filter-query"
                name="q"
                label="بحث بالاسم"
                placeholder="اسم اللاعب أو الفريق"
                value={query}
            />
            <FilterSelect
                id="players-filter-team"
                name="team"
                label="الفريق"
                allLabel="كل الفرق"
                value={team}
                options={teams}
            />
            <FilterSelect
                id="players-filter-position"
                name="position"
                label="المركز"
                allLabel="كل المراكز"
                value={position}
                options={positions}
            />

            <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">بحث</Button>
                <Button href={routes.players} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </FilterForm>
    );
}
