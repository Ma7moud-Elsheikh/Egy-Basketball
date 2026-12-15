import Form from "next/form";
import { Button } from "@/components/ui/button";
import { FilterSelect, type FilterOption } from "@/components/ui/filter-select";
import { routes } from "@/lib/routes";
import type { MatchesTab } from "./matches-tabs";

export type { FilterOption };

type MatchesFiltersProps = {
    tab: MatchesTab;
    competition?: string;
    team?: string;
    venue?: string;
    competitions: readonly FilterOption[];
    teams: readonly FilterOption[];
    venues: readonly FilterOption[];
};

// Filter bar. It is a plain GET form: submitting it puts the choices in the URL,
// so results can be shared and the page works the same on every visit.
// The parent gives this component a `key` built from the filters, so it resets after navigation.
export function MatchesFilters({
    tab,
    competition,
    team,
    venue,
    competitions,
    teams,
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
            <FilterSelect
                id="matches-filter-team"
                name="team"
                label="الفريق"
                allLabel="كل الفرق"
                value={team}
                options={teams}
            />
            <FilterSelect
                id="matches-filter-venue"
                name="venue"
                label="الملعب"
                allLabel="كل الملاعب"
                value={venue}
                options={venues}
            />

            <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">تطبيق</Button>
                <Button href={`${routes.matches}?tab=${tab}`} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </Form>
    );
}
