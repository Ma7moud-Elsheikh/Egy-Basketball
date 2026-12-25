import {
    ADMIN_LOCKED_MESSAGE,
    ADMIN_WRONG_PASSWORD_MESSAGE,
    adminLoginRateLimiter,
    adminRateLimitMessage,
    ADMIN_REMEMBER_TTL_MS,
    createAdminSessionToken,
    getAdminAuthConfig,
    getClientIp,
    isProduction,
    isSameOriginRequest,
    safeAdminNextPath,
    serializeAdminSessionCookie,
    verifyAdminPassword,
} from "@/lib/admin/auth";

// POST /api/admin/login { password, next? }
// Demo gate: one shared password from ADMIN_PASSWORD, constant-time
// comparison, HMAC-signed httpOnly session cookie, per-IP rate limit.
// Fails closed (503) when the environment is not configured.

function jsonError(error: string, status: number, extraHeaders?: HeadersInit) {
    return Response.json(
        { error },
        { status, headers: { "Cache-Control": "no-store", ...extraHeaders } },
    );
}

export async function POST(request: Request) {
    if (!isSameOriginRequest(request.headers)) {
        return jsonError("طلب غير مسموح من مصدر مختلف.", 403);
    }

    const config = getAdminAuthConfig();
    if (!config.configured) {
        return jsonError(ADMIN_LOCKED_MESSAGE, 503);
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return jsonError("طلب غير صالح.", 400);
    }
    const { password, next, remember } = (body ?? {}) as {
        password?: unknown;
        next?: unknown;
        remember?: unknown;
    };
    if (typeof password !== "string" || password.length === 0 || password.length > 1024) {
        return jsonError(ADMIN_WRONG_PASSWORD_MESSAGE, 401);
    }

    const ip = getClientIp(request.headers);
    const limit = adminLoginRateLimiter.check(ip);
    if (!limit.allowed) {
        return jsonError(adminRateLimitMessage(limit.retryAfterMs), 429, {
            "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)),
        });
    }

    if (!verifyAdminPassword(password, config.password)) {
        adminLoginRateLimiter.recordFailure(ip);
        return jsonError(ADMIN_WRONG_PASSWORD_MESSAGE, 401);
    }

    adminLoginRateLimiter.recordSuccess(ip);
    const rememberDevice = remember === true;
    const token = createAdminSessionToken(
        config.secret,
        Date.now(),
        rememberDevice ? ADMIN_REMEMBER_TTL_MS : undefined,
        rememberDevice,
    );
    return Response.json(
        { ok: true, next: safeAdminNextPath(typeof next === "string" ? next : null) },
        {
            headers: {
                "Cache-Control": "no-store",
                "Set-Cookie": serializeAdminSessionCookie(token, {
                    secure: isProduction(),
                    ...(rememberDevice
                        ? { maxAgeSeconds: Math.floor(ADMIN_REMEMBER_TTL_MS / 1000) }
                        : {}),
                }),
            },
        },
    );
}
