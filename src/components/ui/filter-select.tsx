export type FilterOption = { value: string; label: string };

type FilterSelectProps = {
    /** Unique id on the page, used to link the label to the select. */
    id: string;
    name: string;
    label: string;
    allLabel: string;
    value?: string;
    options: readonly FilterOption[];
};

// A labeled native <select> for filter forms. It is uncontrolled: the selected value
// comes from the URL, and the parent form resets it through a `key` after navigation.
export function FilterSelect({ id, name, label, allLabel, value, options }: FilterSelectProps) {
    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={id} className="text-sm text-ink-muted">
                {label}
            </label>
            <select
                id={id}
                name={name}
                defaultValue={value ?? ""}
                className="min-h-11 w-full rounded-chip border border-white/15 bg-navy-800 px-3 text-ink"
            >
                <option value="">{allLabel}</option>
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
        </div>
    );
}
