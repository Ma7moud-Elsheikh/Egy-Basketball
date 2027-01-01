import { randomBytes } from "node:crypto";

import {
    ADMIN_ABSOLUTE_TTL_MS,
    ADMIN_LOCKED_MESSAGE,
    ADMIN_SESSION_TTL_MS,
    ADMIN_WRONG_PASSWORD_MESSAGE,
    adminRateLimitMessage,
    ADMIN_REMEMBER_TTL_MS,
    createAdminSessionToken,
    getAdminAuthConfig,
    getClientIp,
    isProduction,
    isSameOriginRequest,
    readAdminSessionPayload,
    safeAdminNextPath,
    serializeAdminSessionCookie,
    verifyAdminPassword,
} from "@/lib/admin/auth";
import { clearRateLimit, consumeRateLimit, registerAdminSession } from "@/lib/admin/session-store";
import {
    adminUsersEnabled,
    isPlausibleAdminEmail,
    normalizeAdminEmail,
    sharedPasswordDisabled,
    verifyAdminUserPassword,
    type AdminRole,
} from "@/lib/admin/users";
import { getDb, hasDatabaseUrl } from "@/db";
import { adminUsers } from "@/db/schema";
import { eq } from "drizzle-orm";

// POST /api/admin/login { password, email?, next?, remember? }
// Shared password from ADMIN_PASSWORD (minimum 12 characters), or —
// when ADMIN_USERS_ENABLED=1 — a named account (email + password,
// Stage 4; see docs/ADMIN_USERS.md). ADMIN_SHARED_PASSWORD_DISABLED=1
// retires the shared password once accounts exist.
// constant-time comparison, HMAC-signed httpOnly session cookie bound
// to the current password, registered server-side so logout revokes
// it, and an atomic shared rate limit in Postgres when a database is
// configured. Fails closed (503) when unconfigured or when the
// session cannot be registered — never issues an unrevocable token.

const LOGIN_SCOPE = "admin-login";
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;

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
    const { password, email, next, remember } = (body ?? {}) as {
        password?: unknown;
        email?: unknown;
        next?: unknown;
        remember?: unknown;
    };
    if (typeof password !== "string" || password.length === 0 || password.length > 1024) {
        return jsonError(ADMIN_WRONG_PASSWORD_MESSAGE, 401);
    }

    const ip = getClientIp(request.headers);

    // Named-account login (Stage 4): only when explicitly enabled.
    const emailText = typeof email === "string" ? normalizeAdminEmail(email) : "";
    if (emailText) {
        if (!adminUsersEnabled()) {
            return jsonError("الدخول بالحسابات المسماة غير مفعّل على الخادم.", 403);
        }
        return loginAsUser({
            email: emailText,
            password,
            next,
            remember: remember === true,
            ip,
            secret: config.secret,
        });
    }
    if (sharedPasswordDisabled()) {
        return jsonError(
            "الدخول بكلمة السر المشتركة اتوقف. سجّل دخول بحسابك (البريد وكلمة السر).",
            403,
        );
    }

    if (!verifyAdminPassword(password, config.password)) {
        // Count the failure atomically BEFORE answering: concurrent
        // guesses across instances share one counter and cannot race
        // past the budget.
        const verdict = await consumeRateLimit(LOGIN_SCOPE, ip, {
            maxAttempts: MAX_FAILURES,
            windowMs: WINDOW_MS,
        });
        if (verdict === "unavailable") {
            return jsonError(
                "تعذّر التحقق من حد محاولات الدخول في قاعدة البيانات. شغّل npm run db:migrate وحاول مرة أخرى.",
                503,
            );
        }
        if (!verdict.allowed) {
            return jsonError(adminRateLimitMessage(verdict.retryAfterMs), 429, {
                "Retry-After": String(Math.ceil(verdict.retryAfterMs / 1000)),
            });
        }
        return jsonError(ADMIN_WRONG_PASSWORD_MESSAGE, 401);
    }

    // Correct password, but an IP already over the failure budget must
    // still wait — otherwise the limit only slows wrong guesses while
    // a correct guess from a sprayed IP walks straight in. Peek by
    // consuming one slot only when failures already exhausted it:
    // consumeRateLimit counts attempts, so check with a 0-budget probe
    // is wrong; instead rely on the failure counter state via a
    // dedicated consume that we immediately clear on success.
    const probe = await consumeRateLimit(LOGIN_SCOPE, ip, {
        maxAttempts: MAX_FAILURES,
        windowMs: WINDOW_MS,
    });
    if (probe === "unavailable") {
        return jsonError(
            "تعذّر التحقق من حد محاولات الدخول في قاعدة البيانات. شغّل npm run db:migrate وحاول مرة أخرى.",
            503,
        );
    }
    if (!probe.allowed) {
        return jsonError(adminRateLimitMessage(probe.retryAfterMs), 429, {
            "Retry-After": String(Math.ceil(probe.retryAfterMs / 1000)),
        });
    }
    await clearRateLimit(LOGIN_SCOPE, ip);

    const rememberDevice = remember === true;
    const now = Date.now();
    const jti = randomBytes(16).toString("base64url");
    const token = createAdminSessionToken(
        config.secret,
        now,
        rememberDevice ? ADMIN_REMEMBER_TTL_MS : ADMIN_SESSION_TTL_MS,
        rememberDevice,
        {
            actor: config.actor,
            role: config.role,
            password: config.password,
            jti,
            issuedAt: now,
            absoluteExpiresAt: now + ADMIN_ABSOLUTE_TTL_MS,
        },
    );
    const payload = readAdminSessionPayload(token, config.secret, now, config.password);
    if (!payload) return jsonError("تعذّر إنشاء الجلسة. حاول مرة أخرى.", 500);
    try {
        await registerAdminSession({
            jti: payload.jti,
            actor: payload.actor,
            role: payload.role,
            expiresAt: payload.exp,
            absoluteExpiresAt: payload.abs,
        });
    } catch (error) {
        console.error(
            "admin session registration failed",
            error instanceof Error ? error.name : "UnknownError",
        );
        return jsonError(
            "تعذّر تسجيل الجلسة في قاعدة البيانات (غالبًا الهجرات الجديدة لسه ما اتطبقتش). شغّل npm run db:migrate وبعدين سجّل دخول مرة أخرى.",
            503,
        );
    }
    return Response.json(
        { ok: true, next: safeAdminNextPath(typeof next === "string" ? next : null) },
        {
            headers: {
                "Cache-Control": "no-store",
                "Set-Cookie": serializeAdminSessionCookie(token, {
                    secure: isProduction(),
                    maxAgeSeconds: Math.max(0, Math.floor((payload.exp - now) / 1000)),
                }),
            },
        },
    );
}


const WRONG_CREDENTIALS_MESSAGE = "البريد أو كلمة المرور غير صحيحة، حاول مرة أخرى.";

async function loginAsUser(input: {
    email: string;
    password: string;
    next: unknown;
    remember: boolean;
    ip: string;
    secret: string;
}): Promise<Response> {
    if (!isPlausibleAdminEmail(input.email) || !hasDatabaseUrl()) {
        return jsonError(WRONG_CREDENTIALS_MESSAGE, 401);
    }
    const rateKey = `${input.ip}|${input.email}`;
    let user: {
        id: string;
        displayName: string;
        passwordHash: string;
        role: AdminRole;
        isActive: boolean;
        deletedAt: Date | null;
    } | undefined;
    try {
        const rows = await getDb()
            .select({
                id: adminUsers.id,
                displayName: adminUsers.displayName,
                passwordHash: adminUsers.passwordHash,
                role: adminUsers.role,
                isActive: adminUsers.isActive,
                deletedAt: adminUsers.deletedAt,
            })
            .from(adminUsers)
            .where(eq(adminUsers.email, input.email))
            .limit(1);
        user = rows[0] as typeof user;
    } catch {
        return jsonError(
            "تعذّر التحقق من الحساب في قاعدة البيانات (غالبًا الهجرات لسه ما اتطبقتش). شغّل npm run db:migrate وحاول مرة أخرى.",
            503,
        );
    }

    const valid =
        user !== undefined &&
        user.isActive &&
        !user.deletedAt &&
        verifyAdminUserPassword(input.password, user.passwordHash);
    if (!valid || !user) {
        const verdict = await consumeRateLimit(LOGIN_SCOPE, rateKey, {
            maxAttempts: MAX_FAILURES,
            windowMs: WINDOW_MS,
        });
        if (verdict === "unavailable") {
            return jsonError(
                "تعذّر التحقق من حد محاولات الدخول في قاعدة البيانات. شغّل npm run db:migrate وحاول مرة أخرى.",
                503,
            );
        }
        if (!verdict.allowed) {
            return jsonError(adminRateLimitMessage(verdict.retryAfterMs), 429, {
                "Retry-After": String(Math.ceil(verdict.retryAfterMs / 1000)),
            });
        }
        return jsonError(WRONG_CREDENTIALS_MESSAGE, 401);
    }

    const probe = await consumeRateLimit(LOGIN_SCOPE, rateKey, {
        maxAttempts: MAX_FAILURES,
        windowMs: WINDOW_MS,
    });
    if (probe === "unavailable") {
        return jsonError(
            "تعذّر التحقق من حد محاولات الدخول في قاعدة البيانات. شغّل npm run db:migrate وحاول مرة أخرى.",
            503,
        );
    }
    if (!probe.allowed) {
        return jsonError(adminRateLimitMessage(probe.retryAfterMs), 429, {
            "Retry-After": String(Math.ceil(probe.retryAfterMs / 1000)),
        });
    }
    await clearRateLimit(LOGIN_SCOPE, rateKey);

    const now = Date.now();
    const jti = randomBytes(16).toString("base64url");
    const actor = user.displayName || input.email;
    const token = createAdminSessionToken(
        input.secret,
        now,
        input.remember ? ADMIN_REMEMBER_TTL_MS : ADMIN_SESSION_TTL_MS,
        input.remember,
        {
            actor,
            role: user.role,
            // Bind the token to the stored hash: reset/deactivate kills it.
            password: user.passwordHash,
            uid: user.id,
            auth: "user",
            jti,
            issuedAt: now,
            absoluteExpiresAt: now + ADMIN_ABSOLUTE_TTL_MS,
        },
    );
    const payload = readAdminSessionPayload(token, input.secret, now);
    if (!payload) return jsonError("تعذّر إنشاء الجلسة. حاول مرة أخرى.", 500);
    try {
        await registerAdminSession({
            jti: payload.jti,
            actor: payload.actor,
            role: payload.role,
            expiresAt: payload.exp,
            absoluteExpiresAt: payload.abs,
        });
        await getDb()
            .update(adminUsers)
            .set({ lastLoginAt: new Date(now) })
            .where(eq(adminUsers.id, user.id))
            .catch(() => undefined);
    } catch (error) {
        console.error(
            "admin user session registration failed",
            error instanceof Error ? error.name : "UnknownError",
        );
        return jsonError(
            "تعذّر تسجيل الجلسة في قاعدة البيانات (غالبًا الهجرات الجديدة لسه ما اتطبقتش). شغّل npm run db:migrate وبعدين سجّل دخول مرة أخرى.",
            503,
        );
    }
    return Response.json(
        {
            ok: true,
            next: safeAdminNextPath(typeof input.next === "string" ? input.next : null),
        },
        {
            headers: {
                "Cache-Control": "no-store",
                "Set-Cookie": serializeAdminSessionCookie(token, {
                    secure: isProduction(),
                    maxAgeSeconds: Math.max(0, Math.floor((payload.exp - now) / 1000)),
                }),
            },
        },
    );
}
