import { NextResponse, type NextRequest } from "next/server";
import {
    ADMIN_REMEMBER_TTL_MS,
    ADMIN_SESSION_COOKIE,
    createAdminSessionToken,
    isProduction,
    readAdminSessionPayload,
    serializeAdminSessionCookie,
    authorizeAdminRequest,
    getAdminAuthConfig,
    readCookie,
    safeAdminNextPath,
    verifyAdminSessionToken,
} from "@/lib/admin/auth";

// Admin gate (Next.js 16 renamed middleware to proxy; Node.js runtime).
//
// Protects every dashboard page under /admin/* and every API route under
// /api/admin/*, except the login page and the login/logout endpoints
// themselves. Fails CLOSED: when ADMIN_PASSWORD / ADMIN_SESSION_SECRET
// are not configured, pages redirect to the login page (which shows the
// Arabic "locked" explanation) and API routes answer 503 — the
// dashboard is never silently open, in development or production.
//
// This is the first line of defense only: route handlers re-check the
// session themselves (see src/app/api/admin/seed/route.ts).

const PUBLIC_ADMIN_PATHS = new Set(["/admin/login", "/api/admin/login", "/api/admin/logout"]);

function withNoStore(response: NextResponse): NextResponse {
    response.headers.set("Cache-Control", "no-store");
    return response;
}

export function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;
    const cookieHeader = request.headers.get("cookie");

    if (PUBLIC_ADMIN_PATHS.has(pathname)) {
        // Already signed in? Skip the login form and go to the target.
        if (pathname === "/admin/login") {
            const config = getAdminAuthConfig();
            const token = readCookie(cookieHeader, ADMIN_SESSION_COOKIE);
            if (config.configured && verifyAdminSessionToken(token, config.secret)) {
                const next = safeAdminNextPath(request.nextUrl.searchParams.get("next"));
                return withNoStore(NextResponse.redirect(new URL(next, request.url)));
            }
        }
        return withNoStore(NextResponse.next());
    }

    const verdict = authorizeAdminRequest(cookieHeader);
    if (verdict.ok) {
        const response = withNoStore(NextResponse.next());
        // Sliding renewal: a remembered device re-issues its signed
        // cookie on every dashboard visit, so the 3-day window counts
        // from the last opening, never from the original login.
        const config = getAdminAuthConfig();
        const token = readCookie(cookieHeader, ADMIN_SESSION_COOKIE);
        const payload = config.configured
            ? readAdminSessionPayload(token, config.secret)
            : null;
        if (config.configured && payload?.remember) {
            const renewed = createAdminSessionToken(
                config.secret,
                Date.now(),
                ADMIN_REMEMBER_TTL_MS,
                true,
            );
            response.headers.set(
                "Set-Cookie",
                serializeAdminSessionCookie(renewed, {
                    secure: isProduction(),
                    maxAgeSeconds: Math.floor(ADMIN_REMEMBER_TTL_MS / 1000),
                }),
            );
        }
        return response;
    }

    if (pathname.startsWith("/api/")) {
        return withNoStore(NextResponse.json({ error: verdict.error }, { status: verdict.status }));
    }

    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("next", safeAdminNextPath(`${pathname}${search}`));
    return withNoStore(NextResponse.redirect(loginUrl));
}

export const config = {
    matcher: ["/admin", "/admin/:path*", "/api/admin", "/api/admin/:path*"],
};
