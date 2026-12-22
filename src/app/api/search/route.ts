import { searchAll } from "@/lib/data";
import { routes } from "@/lib/routes";

// Instant-search suggestions for the header box. Returns small grouped
// results (clubs, teams, competitions, news) as plain links; the full
// search page (/search) remains the complete, shareable result view.

export type SearchSuggestion = {
    kind: "club" | "team" | "competition" | "news";
    label: string;
    hint: string;
    href: string;
};

export async function GET(request: Request) {
    const query = new URL(request.url).searchParams.get("q")?.slice(0, 100) ?? "";
    if (query.trim().length < 2) return Response.json({ suggestions: [] });

    const results = await searchAll(query, 4);
    const suggestions: SearchSuggestion[] = [
        ...results.clubs.map(
            (club): SearchSuggestion => ({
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
            }),
        ),
        ...results.teams.map(
            (team): SearchSuggestion => ({
                kind: "team",
                label: team.name,
                // Competition context distinguishes same-named squads.
                hint: team.contextLabel ? `فريق · ${team.contextLabel}` : "فريق",
                href: routes.team(team.slug),
            }),
        ),
        ...results.competitions.map(
            (competition): SearchSuggestion => ({
                kind: "competition",
                label: competition.name,
                hint: "بطولة",
                href: routes.competition(competition.slug),
            }),
        ),
        ...results.news.map(
            (article): SearchSuggestion => ({
                kind: "news",
                label: article.title,
                hint: "خبر",
                href: routes.article(article.slug),
            }),
        ),
    ];

    return Response.json({ suggestions: suggestions.slice(0, 10) });
}
