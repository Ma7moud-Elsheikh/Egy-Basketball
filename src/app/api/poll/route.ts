import { castVote, getPollCounts, voterHash } from "@/lib/server/content";

// Fan poll «مين هيكسب؟» — real collective votes in Neon.
//   GET  /api/poll?matchId=...        -> { configured, counts }
//   POST /api/poll { matchId, side }  -> { ok, counts, alreadyVoted }
// One vote per voter (salted IP+UA hash, raw IP never stored),
// unchangeable, closes at match start — enforced server-side.

const NO_STORE = { "Cache-Control": "no-store" } as const;
// Counts are one tiny Neon query per request; a 10s shared cache keeps
// a busy match page from turning every visitor into a database read.
// A vote POST still returns the fresh counts immediately.
const COUNTS_CACHE = {
    "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30",
} as const;

export async function GET(request: Request) {
    const matchId = new URL(request.url).searchParams.get("matchId") ?? "";
    if (!matchId || matchId.length > 200) {
        return Response.json({ error: "معرّف مباراة غير صالح." }, { status: 400, headers: NO_STORE });
    }
    const counts = await getPollCounts(matchId);
    return Response.json(
        { configured: counts !== null, counts },
        { headers: COUNTS_CACHE },
    );
}

export async function POST(request: Request) {
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return Response.json({ error: "طلب غير صالح." }, { status: 400, headers: NO_STORE });
    }
    const { matchId, side } = (body ?? {}) as { matchId?: unknown; side?: unknown };
    if (
        typeof matchId !== "string" ||
        !matchId ||
        matchId.length > 200 ||
        (side !== "home" && side !== "away")
    ) {
        return Response.json({ error: "طلب تصويت غير صالح." }, { status: 400, headers: NO_STORE });
    }
    const ip =
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        request.headers.get("x-real-ip") ??
        "unknown";
    const hash = voterHash(ip, request.headers.get("user-agent") ?? "");
    const result = await castVote(matchId, side, hash);
    if (!result.ok) {
        return Response.json({ error: result.error }, { status: result.status, headers: NO_STORE });
    }
    return Response.json(
        { ok: true, counts: result.counts, alreadyVoted: result.alreadyVoted },
        { headers: NO_STORE },
    );
}
