import Form from "next/form";
import { Button } from "@/components/ui/button";
import { FilterSelect, type FilterOption } from "@/components/ui/filter-select";
import { routes } from "@/lib/routes";

type CompetitionsFiltersProps = {
    gender?: string;
    age?: string;
    governorate?: string;
    genders: readonly FilterOption[];
    ages: readonly FilterOption[];
    governorates: readonly FilterOption[];
};

// Filter bar: a plain GET form that keeps the choices in the URL.
// The parent gives it a `key` built from the filters, so it resets after navigation.
export function CompetitionsFilters({
    gender,
    age,
    governorate,
    genders,
    ages,
    governorates,
}: CompetitionsFiltersProps) {
    return (
        <Form
            action={routes.competitions}
            aria-label="فلاتر البطولات"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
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
                <Button type="submit">تطبيق</Button>
                <Button href={routes.competitions} variant="ghost">
                    مسح الفلاتر
                </Button>
            </div>
        </Form>
    );
}
