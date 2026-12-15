import Form from "next/form";
import { Button } from "@/components/ui/button";
import { FilterSearch } from "@/components/ui/filter-search";
import { FilterSelect, type FilterOption } from "@/components/ui/filter-select";
import { routes } from "@/lib/routes";
import type { MatchesTab } from "./matches-tabs";

export type { FilterOption };

type MatchesFiltersProps = {
    tab: MatchesTab;
    competition?: string;
    query?: string;
    venue?: string;
    competitions: readonly FilterOption[];
    venues: readonly FilterOption[];
};

// Filter bar. It is a plain GET form: submitting it puts the choices in the URL,
// so results can be shared and the page works the same on every visit.
// The parent gives this component a `key` built from the filters, so it resets after navigation.
export function MatchesFilters({
    tab,
    competition,
    query,
    venue,
    competitions,
    venues,
}: MatchesFiltersProps) {
    return (
        <Form
            action={routes.matches}
            aria-label="فلاتر المباريات"
            className="surface-solid rounded-card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
            <input type="hidden" name="tab" value={tab} />

            <FilterSelect
                id="matches-filter-competition"
                name="competition"
                label="البطولة"
                allLabel="كل البطولات"
                value={competition}
                options={competitions}
            />
            {/* A text search, not a select: the imported data has 1,783 teams. */}
            <FilterSearch
                id="matches-filter-query"
                name="q"
                label="بحث بالفريق"
                placeholder="اسم الفريق"
                value={query}
            />
            {venues.length > 0 ? (
                <FilterSelect
                    id="matches-filter-venue"
                    name="venue"
                    label="الملعب"
                    allLabel="كل الملاعب"
                    value={venue}
                    options={venues}
                />
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">تطبيق</Button>
                <Button href={`${routes.matches}?tab=${tab}`} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </Form>
    );
}
