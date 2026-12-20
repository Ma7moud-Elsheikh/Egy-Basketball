import {
    isProduction,
    isSameOriginRequest,
    serializeClearedAdminSessionCookie,
} from "@/lib/admin/auth";

// POST /api/admin/logout — clears the session cookie. Idempotent and
// safe to call while already signed out; the same-origin check stops a
// cross-site page from force-logging the admin out.

export async function POST(request: Request) {
    if (!isSameOriginRequest(request.headers)) {
        return Response.json(
            { error: "طلب غير مسموح من مصدر مختلف." },
            { status: 403, headers: { "Cache-Control": "no-store" } },
        );
    }
    return Response.json(
        { ok: true },
        {
            headers: {
                "Cache-Control": "no-store",
                "Set-Cookie": serializeClearedAdminSessionCookie({ secure: isProduction() }),
            },
        },
    );
}
