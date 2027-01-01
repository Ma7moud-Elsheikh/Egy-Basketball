import { getClientIp } from "@/lib/admin/auth";
import { searchAll } from "@/lib/data";
import { rateLimitedResponse, searchRateLimiter } from "@/lib/server/rate-limit";
import { routes } from "@/lib/routes";
import { normalizeSearchText } from "@/lib/text";

// Instant-search suggestions for the header box. Returns small grouped
// results (clubs, teams, competitions, news, stats pages) as plain links; the full
// search page (/search) remains the complete, shareable result view.

export type SearchSuggestion = {
    kind: "club" | "team" | "competition" | "news" | "stats";
    label: string;
    hint: string;
    href: string;
};

// Suggestions come from the tag-invalidated dataset, so a short
// shared cache keeps keystroke traffic off the function. It must
// stay short: at s-maxage=300 + an hour of stale-while-revalidate, a
// suggestion list cached before a dashboard save (often the empty
// list for a brand-new name) kept answering long after the entity
// existed (2027-01-01 QA search inconsistency).
const CACHE_HEADERS = {
    "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
} as const;

export async function GET(request: Request) {
    const query = new URL(request.url).searchParams.get("q")?.slice(0, 100) ?? "";
    if (query.trim().length < 2)
        return Response.json({ suggestions: [] }, { headers: CACHE_HEADERS });

    // Per-IP ceiling on origin hits (the CDN serves repeats for a
    // minute): keystroke bursts from one client stay far below this,
    // a script enumerating queries does not.
    const limit = searchRateLimiter.consume(getClientIp(request.headers));
    if (!limit.allowed) return rateLimitedResponse(limit.retryAfterMs);

    const results = await searchAll(query, 4);
    const suggestions: SearchSuggestion[] = [
        ...results.clubs.map((club): SearchSuggestion => ({
            kind: "club",
            label: club.name,
            // Place/branch in the hint: same-named club records must
            // not read as identical duplicate rows.
            hint: [
                "نادي",
                club.nameEn,
                club.regionLabel ?? club.governorate?.name,
                `${club.teams.length} فريق`,
            ]
                .filter(Boolean)
                .join(" · "),
            href: routes.club(club.slug),
        })),
        ...results.teams.map((team): SearchSuggestion => ({
            kind: "team",
            label: team.name,
            // Competition context distinguishes same-named squads.
            hint: team.contextLabel ? `فريق · ${team.contextLabel}` : "فريق",
            href: routes.team(team.slug),
        })),
        ...results.competitions.map((competition): SearchSuggestion => ({
            kind: "competition",
            label: competition.name,
            hint: "بطولة",
            href: routes.competition(competition.slug),
        })),
        ...results.news.map((article): SearchSuggestion => ({
            kind: "news",
            label: article.title,
            hint: "خبر",
            href: routes.article(article.slug),
        })),
        // Stats pages match on title/competition/season/team/player;
        // the hint names what matched (e.g. the player) so a player
        // search explains why this page is suggested.
        ...results.statsPages.map((page): SearchSuggestion => ({
            kind: "stats",
            label: page.title,
            hint: `إحصائيات · ${page.matchedLabel}`,
            href: routes.statsPage(page.slug),
        })),
    ];

    // No indistinguishable duplicate rows (2026-12-25 live review): two
    // records whose label and hint read the same — apart from spelling
    // variants or a "(+N بطولة أخرى)" counter — are suggested once.
    const seen = new Set<string>();
    const unique = suggestions.filter((suggestion) => {
        const hint = suggestion.hint.replace(/\s*\(\+\d+ بطولة أخرى\)/g, "");
        const key = `${suggestion.kind}|${normalizeSearchText(suggestion.label)}|${normalizeSearchText(hint)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });

    return Response.json({ suggestions: unique.slice(0, 10) }, { headers: CACHE_HEADERS });
}
