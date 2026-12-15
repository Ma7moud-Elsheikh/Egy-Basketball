type FilterSearchProps = {
    /** Unique id on the page, used to link the label to the input. */
    id: string;
    name: string;
    label: string;
    placeholder?: string;
    value?: string;
};

// A labeled search field for filter forms. It is uncontrolled: the value comes from the URL,
// and the parent form resets it through a `key` after navigation.
export function FilterSearch({ id, name, label, placeholder, value }: FilterSearchProps) {
    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={id} className="text-sm text-ink-muted">
                {label}
            </label>
            <input
                id={id}
                name={name}
                type="search"
                autoComplete="off"
                defaultValue={value ?? ""}
                placeholder={placeholder}
                className="min-h-11 w-full rounded-chip border border-white/15 bg-navy-800 px-3 text-ink placeholder:text-ink-muted"
            />
        </div>
    );
}
