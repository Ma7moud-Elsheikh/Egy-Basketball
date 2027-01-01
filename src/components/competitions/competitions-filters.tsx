import { FilterForm } from "@/components/ui/filter-form";
import { Button } from "@/components/ui/button";
import { FilterSearch } from "@/components/ui/filter-search";
import { FilterSelect, type FilterOption } from "@/components/ui/filter-select";
import { routes } from "@/lib/routes";

type CompetitionsFiltersProps = {
    query?: string;
    gender?: string;
    age?: string;
    governorate?: string;
    genders: readonly FilterOption[];
    ages: readonly FilterOption[];
    governorates: readonly FilterOption[];
};

// Filter bar: instant search/select via FilterForm, GET form without JS.
// The parent gives it a `key` built from the filters, so it resets after navigation.
export function CompetitionsFilters({
    query,
    gender,
    age,
    governorate,
    genders,
    ages,
    governorates,
}: CompetitionsFiltersProps) {
    return (
        <FilterForm
            action={routes.competitions}
            ariaLabel="فلاتر البطولات"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
        >
            <FilterSearch
                id="competitions-filter-query"
                name="q"
                label="بحث بالاسم"
                placeholder="اسم البطولة"
                value={query}
            />
            <FilterSelect
                id="competitions-filter-gender"
                name="gender"
                label="النوع"
                allLabel="الكل"
                value={gender}
                options={genders}
            />
            <FilterSelect
                id="competitions-filter-age"
                name="age"
                label="الفئة العمرية"
                allLabel="كل الفئات"
                value={age}
                options={ages}
            />
            <FilterSelect
                id="competitions-filter-governorate"
                name="governorate"
                label="المحافظة"
                allLabel="كل المحافظات"
                value={governorate}
                options={governorates}
            />

            <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">بحث</Button>
                <Button href={routes.competitions} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </FilterForm>
    );
}
