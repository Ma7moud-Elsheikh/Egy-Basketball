import { NextResponse, type NextRequest } from "next/server";
import {
    ADMIN_REMEMBER_TTL_MS,
    ADMIN_SESSION_COOKIE,
    createAdminSessionToken,
    isProduction,
    readAdminSessionPayload,
    serializeAdminSessionCookie,
    getAdminAuthConfig,
    readCookie,
    safeAdminNextPath,
} from "@/lib/admin/auth";
import { authorizeAdminRequestFull } from "@/lib/admin/session-store";
import { ADMIN_FORBIDDEN_MESSAGE, roleCanPerform } from "@/lib/admin/users";

// Admin gate (Next.js 16 renamed middleware to proxy; Node.js runtime).
//
// Protects every dashboard page under /admin/* and every API route under
// /api/admin/*, except the login page and the login/logout endpoints
// themselves. Fails CLOSED: when ADMIN_PASSWORD / ADMIN_SESSION_SECRET
// are not configured, pages redirect to the login page (which shows the
// Arabic "locked" explanation) and API routes answer 503 — the
// dashboard is never silently open, in development or production.
//
// Authorization is signature + password binding + the server-side
// session registry (revocation), checked here and re-checked in every
// route handler (defense in depth).

const PUBLIC_ADMIN_PATHS = new Set(["/admin/login", "/api/admin/login", "/api/admin/logout"]);

function withNoStore(response: NextResponse): NextResponse {
    response.headers.set("Cache-Control", "no-store");
    return response;
}

export async function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;
    const cookieHeader = request.headers.get("cookie");

    if (PUBLIC_ADMIN_PATHS.has(pathname)) {
        // Already signed in (and not revoked)? Skip the login form.
        if (pathname === "/admin/login") {
            const verdict = await authorizeAdminRequestFull(cookieHeader);
            if (verdict.ok) {
                const next = safeAdminNextPath(request.nextUrl.searchParams.get("next"));
                return withNoStore(NextResponse.redirect(new URL(next, request.url)));
            }
        }
        return withNoStore(NextResponse.next());
    }

    const verdict = await authorizeAdminRequestFull(cookieHeader);
    if (verdict.ok) {
        // Role enforcement (Stage 4): viewer is read-only, editor
        // cannot delete registrations. Central here for every
        // /api/admin/* mutation; handlers re-check where it matters.
        if (
            pathname.startsWith("/api/admin/") &&
            !roleCanPerform(verdict.role, request.method, pathname)
        ) {
            return withNoStore(
                NextResponse.json({ error: ADMIN_FORBIDDEN_MESSAGE }, { status: 403 }),
            );
        }
        const response = withNoStore(NextResponse.next());
        // Sliding renewal for a remembered device: same jti, same
        // original login instant, same absolute cap — only the sliding
        // expiry moves, and never past the cap. Logout revoking the
        // jti therefore kills every renewed copy at once.
        const config = getAdminAuthConfig();
        const token = readCookie(cookieHeader, ADMIN_SESSION_COOKIE);
        const payload = config.configured
            ? readAdminSessionPayload(token, config.secret, Date.now(), config.password)
            : null;
        if (config.configured && payload?.remember) {
            const now = Date.now();
            const renewed = createAdminSessionToken(
                config.secret,
                now,
                ADMIN_REMEMBER_TTL_MS,
                true,
                {
                    actor: verdict.actor,
                    role: verdict.role,
                    // Preserve named-account identity + pv binding.
                    uid: payload.uid,
                    auth: payload.auth,
                    pv: payload.pv,
                    password: config.password,
                    jti: payload.jti,
                    issuedAt: payload.iat,
                    absoluteExpiresAt: payload.abs,
                },
            );
            const renewedPayload = readAdminSessionPayload(
                renewed,
                config.secret,
                now,
                config.password,
            );
            const maxAgeSeconds = renewedPayload
                ? Math.max(0, Math.floor((renewedPayload.exp - now) / 1000))
                : Math.floor(ADMIN_REMEMBER_TTL_MS / 1000);
            response.headers.set(
                "Set-Cookie",
                serializeAdminSessionCookie(renewed, {
                    secure: isProduction(),
                    maxAgeSeconds,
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
