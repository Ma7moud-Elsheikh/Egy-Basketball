import { getPublicBannerOverrides } from "@/lib/server/content";

// Public banner overrides (zone/service slots) from the database.
// Empty object when none are set or the database is unavailable, so the
// built-in cinematic banners show.
export async function GET() {
    const overrides = await getPublicBannerOverrides();
    return Response.json(
        { overrides },
        { headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" } },
    );
}
