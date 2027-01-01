import { scoreQuery } from "@/lib/data/query";
import type { StatsPage } from "@/lib/stats-pages";
import { normalizeSearchText } from "@/lib/text";
import type { StatsSearchResult } from "@/types";

// Search over published stats pages (Phase 3, 2027-01-01). Pure: the
// caller supplies the pages from getPublicStatsPages(), which is
// tag-cached (daily revalidate, invalidated on every dashboard save),
// so searching never pulls stats rows from Neon per keystroke.
//
// A page matches on its title / competition / season, a team name, or
// a player name; the result says WHICH of those matched and links to
// /stats/<slug>. Searching «إحصائيات»/«stats» lists the published
// pages themselves (the old search page hardcoded one U14 link for
// that query, which kept answering even after the page was deleted).

function isStatsIndexQuery(normalizedQuery: string): boolean {
    return normalizedQuery.includes("احصا") || normalizedQuery.includes("stats");
}

export function searchStatsPages(
    pages: readonly StatsPage[],
    query: string,
    limit = 5,
): StatsSearchResult[] {
    const needle = normalizeSearchText(query);
    if (needle.length < 2) return [];
    const indexQuery = isStatsIndexQuery(needle);

    const scored: { result: StatsSearchResult; score: number }[] = [];
    for (const page of pages) {
        const pageScore = scoreQuery(query, [
            { text: page.title, weight: 3 },
            { text: page.competition, weight: 2 },
            { text: page.season, weight: 1 },
        ]);

        let bestTeam: { name: string; score: number } | null = null;
        const matchedPlayers: { name: string; teamName: string; score: number }[] = [];
        for (const team of page.teams) {
            const teamScore = scoreQuery(query, [{ text: team.name, weight: 2 }]);
            if (teamScore !== null && (bestTeam === null || teamScore > bestTeam.score)) {
                bestTeam = { name: team.name, score: teamScore };
            }
            for (const player of team.players) {
                const playerScore = scoreQuery(query, [{ text: player.name, weight: 3 }]);
                if (playerScore !== null) {
                    matchedPlayers.push({ name: player.name, teamName: team.name, score: playerScore });
                }
            }
        }
        matchedPlayers.sort((a, b) => b.score - a.score);

        const score = Math.max(
            pageScore ?? 0,
            bestTeam?.score ?? 0,
            matchedPlayers[0]?.score ?? 0,
            indexQuery ? 1 : 0,
        );
        if (score <= 0) continue;

        let matchedLabel: string;
        if (matchedPlayers.length > 0) {
            const [first] = matchedPlayers;
            matchedLabel =
                `لاعب: ${first.name} · فريق ${first.teamName}` +
                (matchedPlayers.length > 1
                    ? ` (+${matchedPlayers.length - 1} لاعب آخر في نفس الصفحة)`
                    : "");
        } else if (bestTeam) {
            matchedLabel = `فريق: ${bestTeam.name}`;
        } else if (pageScore !== null) {
            matchedLabel = [page.competition, page.season ? `موسم ${page.season}` : ""]
                .filter(Boolean)
                .join(" · ");
        } else {
            matchedLabel = "صفحة إحصائيات";
        }

        scored.push({
            score,
            result: {
                id: page.id,
                slug: page.slug,
                title: page.title,
                competition: page.competition,
                season: page.season,
                matchedLabel,
            },
        });
    }

    return scored
        .sort((a, b) => b.score - a.score || a.result.title.localeCompare(b.result.title, "ar"))
        .slice(0, limit)
        .map((entry) => entry.result);
}
