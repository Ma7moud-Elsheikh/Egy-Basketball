import { getPublicBannerOverrides } from "@/lib/server/content";

// Public banner overrides (zone/service slots) from the database.
// Empty object only when none are set (or a cold process cannot read
// the database yet), so the built-in cinematic banners show. The CDN
// cache stays short and the admin save revalidates this path: at
// s-maxage=300 + an hour of stale-while-revalidate, an empty answer
// cached before a banner save kept hiding saved banners publicly
// (2027-01-01 round 3).
export async function GET() {
    const overrides = await getPublicBannerOverrides();
    return Response.json(
        { overrides },
        {
            headers: {
                "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
            },
        },
    );
}
