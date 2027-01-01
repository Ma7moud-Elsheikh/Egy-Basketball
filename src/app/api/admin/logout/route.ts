import {
    ADMIN_SESSION_COOKIE,
    getAdminAuthConfig,
    isProduction,
    isSameOriginRequest,
    readAdminSessionPayload,
    readCookie,
    serializeClearedAdminSessionCookie,
} from "@/lib/admin/auth";
import { revokeAdminSession } from "@/lib/admin/session-store";

// POST /api/admin/logout — revokes the session server-side (every copy
// of the token, renewed or not, stops working) and clears the cookie.
// Idempotent and safe to call while already signed out; the
// same-origin check stops a cross-site page from force-logging the
// admin out. If revocation cannot reach the database the cookie is
// still cleared and the response says so honestly (502) instead of
// pretending the token is dead.

export async function POST(request: Request) {
    if (!isSameOriginRequest(request.headers)) {
        return Response.json(
            { error: "طلب غير مسموح من مصدر مختلف." },
            { status: 403, headers: { "Cache-Control": "no-store" } },
        );
    }
    const config = getAdminAuthConfig();
    const token = readCookie(request.headers.get("cookie"), ADMIN_SESSION_COOKIE);
    const payload = config.configured
        ? readAdminSessionPayload(token, config.secret, Date.now(), config.password)
        : null;
    let revoked = true;
    if (payload) {
        try {
            await revokeAdminSession(payload.jti);
        } catch (error) {
            revoked = false;
            console.error(
                "admin session revocation failed",
                error instanceof Error ? error.name : "UnknownError",
            );
        }
    }
    return Response.json(
        revoked
            ? { ok: true, revoked: true }
            : {
                  ok: false,
                  revoked: false,
                  error: "اتمسح الكوكي من المتصفح، لكن تعذّر إلغاء الجلسة على الخادم. غيّر ADMIN_PASSWORD أو ADMIN_SESSION_SECRET لو شاكك إن التوكن اتسرّب.",
              },
        {
            status: revoked ? 200 : 502,
            headers: {
                "Cache-Control": "no-store",
                "Set-Cookie": serializeClearedAdminSessionCookie({ secure: isProduction() }),
            },
        },
    );
}
