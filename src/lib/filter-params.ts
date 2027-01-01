// Pure URL building for the public list filters (phase 4): instant search
// and select-on-change navigate with router.replace, preserving every
// parameter the form does not own and always resetting to page 1.

/**
 * Builds the filter href: starts from the current search string, replaces
 * each form field's parameter with its current value (empty values remove
 * the parameter), drops `page`, and keeps everything else untouched.
 */
export function buildFilterHref(
    action: string,
    currentSearch: string,
    entries: readonly (readonly [string, string])[],
): string {
    const params = new URLSearchParams(currentSearch);
    const fieldNames = new Set(entries.map(([name]) => name));
    for (const name of fieldNames) params.delete(name);
    for (const [name, value] of entries) {
        if (value.trim() !== "") params.append(name, value);
    }
    params.delete("page");
    const search = params.toString();
    return search ? `${action}?${search}` : action;
}
