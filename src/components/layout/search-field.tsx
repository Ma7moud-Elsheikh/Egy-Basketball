import Form from "next/form";
import { SearchIcon } from "@/components/ui/icons";
import { routes } from "@/lib/routes";

type SearchFieldProps = {
    /** Unique id on the page, used to link the label to the input. */
    id: string;
    className?: string;
    placeholder?: string;
};

// A search box that sends the visitor to the search page (/search?q=...).
// It is a plain GET form, so it also works before JavaScript loads.
// It is shared by the header, the mobile menu and the footer.
export function SearchField({
    id,
    className = "",
    placeholder = "ابحث عن فريق أو لاعب أو مباراة...",
}: SearchFieldProps) {
    return (
        <Form action={routes.search} role="search" className={`relative ${className}`}>
            <label htmlFor={id} className="sr-only">
                بحث في الموقع
            </label>
            <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
            <input
                id={id}
                name="q"
                type="search"
                autoComplete="off"
                placeholder={placeholder}
                className="h-11 w-full rounded-full border border-white/15 bg-white/10 ps-10 pe-4 text-sm text-ink placeholder:text-ink-muted focus:bg-white/15"
            />
        </Form>
    );
}
