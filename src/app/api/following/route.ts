import { getMatches, resolveFollowedTeamIds } from "@/lib/data";
import { getCairoDateKey, getNow } from "@/lib/time";

// Data for the «متابعاتي» page. Follows live in the visitor's localStorage
// (no account/backend yet), so the page sends the followed team/club slugs
// here and gets their upcoming matches and latest results back.

const MAX_SLUGS = 50;

// Built from the daily-revalidated dataset (dashboard saves invalidate
// it by tag, but this CDN copy is keyed by the slug list and cannot be
// tag-purged): a 1-minute shared cache keeps repeat visits off the
// function, and a just-edited result appears here within that window
// instead of instantly — the match/club pages themselves are immediate.
const CACHE_HEADERS = {
    "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
} as const;

function parseSlugs(value: string | null): string[] {
    if (!value) return [];
    return [
        ...new Set(
            value
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean),
        ),
    ].slice(0, MAX_SLUGS);
}

export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    const teamSlugs = parseSlugs(params.get("teams"));
    const clubSlugs = parseSlugs(params.get("clubs"));

    // One pass over the dataset (see resolveFollowedTeamIds): the old
    // paged getTeams walk needed up to 18 calls because paginate()
    // caps pages at 100, whatever limit the caller asks for.
    const ids = await resolveFollowedTeamIds(teamSlugs, clubSlugs);

    if (ids.length === 0) {
        return Response.json({ upcoming: [], recent: [] }, { headers: CACHE_HEADERS });
    }

    const today = getCairoDateKey(await getNow());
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
