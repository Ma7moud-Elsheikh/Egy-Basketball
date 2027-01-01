import { FilterForm } from "@/components/ui/filter-form";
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
    gender?: string;
    scope?: string;
    age?: string;
    status?: string;
    competitions: readonly FilterOption[];
    venues: readonly FilterOption[];
    ageGroups: readonly FilterOption[];
    statuses: readonly FilterOption[];
};

// Filter bar: instant search/select via FilterForm (choices stay in the
// URL, shareable); a plain GET form without JS.
// The parent gives this component a `key` built from the filters, so it resets after navigation.
export function MatchesFilters({
    tab,
    competition,
    query,
    venue,
    gender,
    scope,
    age,
    status,
    competitions,
    venues,
    ageGroups,
    statuses,
}: MatchesFiltersProps) {
    return (
        <FilterForm
            action={routes.matches}
            ariaLabel="فلاتر المباريات"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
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
            <FilterSelect
                id="matches-filter-age"
                name="age"
                label="الفئة"
                allLabel="كل الفئات"
                value={age}
                options={ageGroups}
            />
            <FilterSelect
                id="matches-filter-gender"
                name="gender"
                label="النوع"
                allLabel="رجال وسيدات"
                value={gender}
                options={[
                    { value: "male", label: "رجال / بنين" },
                    { value: "female", label: "سيدات / بنات" },
                ]}
            />
            <FilterSelect
                id="matches-filter-scope"
                name="scope"
                label="النطاق"
                allLabel="كل النطاقات"
                value={scope}
                options={[
                    { value: "national", label: "على مستوى الجمهورية" },
                    { value: "regional", label: "مناطق" },
                    { value: "international", label: "دولية" },
                ]}
            />
            <FilterSelect
                id="matches-filter-status"
                name="status"
                label="الحالة"
                allLabel="كل الحالات"
                value={status}
                options={statuses}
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
        </FilterForm>
    );
}
