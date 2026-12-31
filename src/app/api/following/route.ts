import { getClubBySlug, getMatches, getTeams } from "@/lib/data";
import { getCairoDateKey, getNow } from "@/lib/time";

// Data for the «متابعاتي» page. Follows live in the visitor's localStorage
// (no account/backend yet), so the page sends the followed team/club slugs
// here and gets their upcoming matches and latest results back.

const MAX_SLUGS = 50;

// Built from the hourly-revalidated dataset; a 60s shared cache keeps
// repeat visits off the function without hiding anything fresher.
const CACHE_HEADERS = {
    "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
} as const;

function parseSlugs(value: string | null): string[] {
    if (!value) return [];
    return [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))].slice(
        0,
        MAX_SLUGS,
    );
}

export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    const teamSlugs = parseSlugs(params.get("teams"));
    const clubSlugs = parseSlugs(params.get("clubs"));

    const teamIds = new Set<string>();
    if (teamSlugs.length > 0) {
        // Resolve slugs through the teams list (1,783 teams: one wide page
        // filtered by slug is cheaper than a query per slug).
        const wanted = new Set(teamSlugs);
        let cursor: string | undefined;
        do {
            const page = await getTeams({}, { limit: 500, cursor });
            for (const team of page.items) {
                if (wanted.has(team.slug)) teamIds.add(team.id);
            }
            cursor = page.nextCursor ?? undefined;
        } while (cursor && teamIds.size < wanted.size);
    }

    for (const slug of clubSlugs) {
        const club = await getClubBySlug(slug);
        for (const team of club?.teams ?? []) teamIds.add(team.id);
    }

    if (teamIds.size === 0) {
        return Response.json({ upcoming: [], recent: [] }, { headers: CACHE_HEADERS });
    }

    const today = getCairoDateKey(await getNow());
    const ids = [...teamIds];
    const [upcoming, recent] = await Promise.all([
        getMatches(
            { teamIds: ids, from: today, status: ["live", "scheduled", "postponed"] },
            { limit: 24 },
        ),
        getMatches(
            { teamIds: ids, status: ["finished", "forfeit", "awarded"], order: "desc" },
            { limit: 24 },
        ),
    ]);

    return Response.json(
        { upcoming: upcoming.items, recent: recent.items },
        { headers: CACHE_HEADERS },
    );
}
