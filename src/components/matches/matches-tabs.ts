import { routes } from "@/lib/routes";

// The three views of the matches page and the URL helpers shared by its components.

export const MATCH_TABS = [
    { id: "today", label: "اليوم" },
    { id: "upcoming", label: "القادمة" },
    { id: "results", label: "النتائج" },
] as const;

export type MatchesTab = (typeof MATCH_TABS)[number]["id"];

export const DEFAULT_TAB: MatchesTab = "today";

/** Reads the tab from the URL. Unknown values fall back to the default tab. */
export function parseTab(value: string | undefined): MatchesTab {
    return MATCH_TABS.find((tab) => tab.id === value)?.id ?? DEFAULT_TAB;
}

export type MatchesQuery = {
    tab: MatchesTab;
    competition?: string;
    team?: string;
    venue?: string;
    query?: string;
    gender?: string;
    scope?: string;
    age?: string;
    status?: string;
    page?: number;
};

/** Builds a /matches link that keeps the active tab and filters. */
export function buildMatchesHref(query: MatchesQuery): string {
    const params = new URLSearchParams();
    params.set("tab", query.tab);

    if (query.competition) params.set("competition", query.competition);
    if (query.team) params.set("team", query.team);
    if (query.venue) params.set("venue", query.venue);
    if (query.query) params.set("q", query.query);
    if (query.gender) params.set("gender", query.gender);
    if (query.scope) params.set("scope", query.scope);
    if (query.age) params.set("age", query.age);
    if (query.status) params.set("status", query.status);
    if (query.page && query.page > 1) params.set("page", String(query.page));

    return `${routes.matches}?${params.toString()}`;
}
