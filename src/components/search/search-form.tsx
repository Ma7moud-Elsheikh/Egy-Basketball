import Form from "next/form";
import { Button } from "@/components/ui/button";
import { FilterSearch } from "@/components/ui/filter-search";
import { routes } from "@/lib/routes";

// Search box: a plain GET form that puts the query in the URL (/search?q=...).
// The parent gives it a `key` built from the query, so it resets after navigation.
export function SearchForm({ query }: { query?: string }) {
    return (
        <Form
            action={routes.search}
            role="search"
            aria-label="بحث في الموقع"
            className="surface-solid rounded-card mt-6 grid gap-4 p-4 sm:grid-cols-[1fr_auto] sm:items-end"
        >
            <FilterSearch
                id="site-search-query"
                name="q"
                label="ابحث في الموقع"
                placeholder="نادٍ، فريق، لاعب، مدرب، بطولة، ملعب، مباراة أو خبر"
                value={query}
            />
            <Button type="submit">بحث</Button>
        </Form>
    );
}
