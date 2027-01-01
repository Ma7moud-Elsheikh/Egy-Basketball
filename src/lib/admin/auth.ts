import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Admin gate for the demo dashboard: ONE shared password from the
// environment plus an HMAC-signed session cookie. This is a demo gate,
// not a user-account system — see docs/ADMIN_SECURITY.md for the limits
// and the planned Auth.js + Postgres replacement after client acceptance.
//
// SERVER ONLY: this module reads ADMIN_PASSWORD / ADMIN_SESSION_SECRET
// and must never be imported from a client component. It is used by
// src/proxy.ts, the /api/admin/* route handlers and the login page
// (server component). It has no Next.js imports so the logic is unit
// tested directly (auth.test.ts).

export const ADMIN_SESSION_COOKIE = "egy_admin_session";

/** Session lifetime: 12 hours, then the admin signs in again. */
export const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * "Remember this device": sliding inactivity window of 3 days. Every
 * dashboard visit re-issues the signed cookie (proxy) with the SAME
 * jti, so the 3-day window counts from the last opening — but never
 * past the absolute cap below, so a stolen token cannot renew itself
 * forever and logout revoking the jti kills every copy at once.
 */
export const ADMIN_REMEMBER_TTL_MS = 3 * 24 * 60 * 60 * 1000;

/** Absolute session cap from the original login, renewal included. */
export const ADMIN_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Minimum shared-password length (raised from 8, 2026-12-31). */
export const MIN_ADMIN_PASSWORD_LENGTH = 12;
const MIN_PASSWORD_LENGTH = MIN_ADMIN_PASSWORD_LENGTH;
const MIN_SECRET_LENGTH = 16;

export const ADMIN_LOCKED_MESSAGE =
    "داشبورد الإدارة مقفول لأن إعدادات الدخول غير مكتملة على الخادم. " +
    "لازم ضبط متغيرات البيئة ADMIN_PASSWORD وADMIN_SESSION_SECRET قبل استخدام الداشبورد.";
export const ADMIN_UNAUTHORIZED_MESSAGE = "لازم تسجيل الدخول أولًا للوصول لداشبورد الإدارة.";
export const ADMIN_WRONG_PASSWORD_MESSAGE = "كلمة المرور غير صحيحة، حاول مرة أخرى.";

export type AdminAuthConfig =
    | { configured: true; password: string; secret: string; actor: string; role: "owner" }
    | { configured: false; missing: string[] };

type EnvLike = Record<string, string | undefined>;

/**
 * Reads the admin gate configuration. Fails CLOSED: if either variable
 * is missing or too short, the dashboard and its API stay locked in
 * every environment (development included — no dev exception).
 */
export function getAdminAuthConfig(env: EnvLike = process.env): AdminAuthConfig {
    const password = env.ADMIN_PASSWORD ?? "";
    const secret = env.ADMIN_SESSION_SECRET ?? "";
    const missing: string[] = [];
    if (password.length < MIN_PASSWORD_LENGTH) missing.push("ADMIN_PASSWORD");
    if (secret.length < MIN_SECRET_LENGTH) missing.push("ADMIN_SESSION_SECRET");
    if (missing.length > 0) return { configured: false, missing };
    // Actor identity written to every audit row. One shared password
    // still means one shared identity until per-user accounts (the
    // admin_users table) are activated — ADMIN_ACTOR_LABEL lets the
    // owner name that identity honestly instead of leaving it blank.
    const actor = (env.ADMIN_ACTOR_LABEL ?? "").trim().slice(0, 80) || "shared-admin";
    return { configured: true, password, secret, actor, role: "owner" };
}

function sha256(value: string): Buffer {
    return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Constant-time password comparison. Both sides are hashed first so the
 * compared buffers always have the same length and the timing does not
 * leak the real password's length or matching prefix.
 */
export function verifyAdminPassword(candidate: string, expected: string): boolean {
    return timingSafeEqual(sha256(candidate), sha256(expected));
}

// ---------------------------------------------------------------------------
// Session token: base64url(JSON payload) + "." + base64url(HMAC-SHA256)
// ---------------------------------------------------------------------------

export type AdminSessionPayload = {
    v: 2;
    /** Actor label recorded in the audit log for this session's writes. */
    actor: string;
    role: "owner" | "editor" | "viewer";
    iat: number;
    exp: number;
    /** Absolute expiry: sliding renewal never passes this instant. */
    abs: number;
    jti: string;
    remember?: boolean;
    /**
     * Password fingerprint: HMAC(secret, password). Changing
     * ADMIN_PASSWORD changes the expected fingerprint, so every
     * previously issued session stops verifying immediately — even
     * copies the server never saw again. For per-user sessions pv is
     * the fingerprint of the user's stored password HASH, checked
     * against the database in authorizeAdminRequestFull, so a password
     * reset or deactivation kills the session the same way.
     */
    pv: string;
    /** admin_users.id for per-user sessions; absent for shared. */
    uid?: string;
    /** "user" = named account, absent/"shared" = shared password. */
    auth?: "shared" | "user";
};

type SessionPayload = AdminSessionPayload;

function sign(payloadPart: string, secret: string): string {
    return createHmac("sha256", secret).update(payloadPart, "utf8").digest("base64url");
}

export function adminPasswordFingerprint(password: string, secret: string): string {
    return createHmac("sha256", secret)
        .update(`egy-admin-password-version:${password}`, "utf8")
        .digest("base64url")
        .slice(0, 32);
}

export type CreateAdminSessionOptions = {
    actor?: string;
    role?: AdminSessionPayload["role"];
    /** Current admin password; binds the token to it (see pv above). */
    password?: string;
    /** admin_users.id + auth kind for per-user sessions (Stage 4). */
    uid?: string;
    auth?: "shared" | "user";
    /** Carry an existing pv verbatim (session renewal in the proxy). */
    pv?: string;
    /** Reuse on renewal so logout revokes every renewed copy at once. */
    jti?: string;
    /** Original login instant, preserved across renewals. */
    issuedAt?: number;
    absoluteExpiresAt?: number;
};

export function createAdminSessionToken(
    secret: string,
    now: number = Date.now(),
    ttlMs: number = ADMIN_SESSION_TTL_MS,
    remember = false,
    options: CreateAdminSessionOptions = {},
): string {
    const iat = options.issuedAt ?? now;
    const abs = options.absoluteExpiresAt ?? iat + ADMIN_ABSOLUTE_TTL_MS;
    const payload: SessionPayload = {
        v: 2,
        actor: options.actor ?? "shared-admin",
        role: options.role ?? "owner",
        iat,
        // Sliding expiry is clamped to the absolute cap.
        exp: Math.min(now + ttlMs, abs),
        abs,
        ...(remember ? { remember: true } : {}),
        jti: options.jti ?? randomBytes(16).toString("base64url"),
        pv:
            options.pv ??
            (options.password ? adminPasswordFingerprint(options.password, secret) : ""),
        ...(options.uid ? { uid: options.uid } : {}),
        ...(options.auth ? { auth: options.auth } : {}),
    };
    const payloadPart = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    return `${payloadPart}.${sign(payloadPart, secret)}`;
}

function parseVerifiedPayload(
    token: string | null | undefined,
    secret: string,
    now: number,
    expectedPassword?: string,
): AdminSessionPayload | null {
    if (!token) return null;
    const parts = token.split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const [payloadPart, signature] = parts;

    // Hash both signatures so timingSafeEqual always compares equal
    // lengths, whatever the attacker sent.
    const expected = sign(payloadPart, secret);
    if (!timingSafeEqual(sha256(signature), sha256(expected))) return null;

    let payload: unknown;
    try {
        payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
    } catch {
        return null;
    }
    if (typeof payload !== "object" || payload === null) return null;
    const p = payload as Partial<SessionPayload>;
    if (
        p.v !== 2 ||
        typeof p.iat !== "number" ||
        typeof p.exp !== "number" ||
        typeof p.abs !== "number" ||
        typeof p.jti !== "string" ||
        p.jti.length === 0 ||
        typeof p.actor !== "string" ||
        typeof p.pv !== "string"
    ) {
        return null;
    }
    // Expired, past the absolute cap, or "issued" implausibly far in
    // the future (60s of clock skew is allowed).
    if (!(p.exp > now && p.abs > now && p.exp <= p.abs && p.iat <= now + 60_000 && p.exp > p.iat)) {
        return null;
    }
    // Per-user tokens bind pv to the user's password hash, which only
    // the database check (authorizeAdminRequestFull) can verify; the
    // shared-password fingerprint must not reject them here.
    if (expectedPassword !== undefined && p.auth !== "user") {
        const expectedPv = adminPasswordFingerprint(expectedPassword, secret);
        if (!timingSafeEqual(sha256(p.pv), sha256(expectedPv))) return null;
    }
    if (p.auth === "user" && (typeof p.uid !== "string" || p.uid.length === 0)) {
        return null;
    }
    return { ...(p as AdminSessionPayload), remember: p.remember === true };
}

export function verifyAdminSessionToken(
    token: string | null | undefined,
    secret: string,
    now: number = Date.now(),
    expectedPassword?: string,
): boolean {
    return parseVerifiedPayload(token, secret, now, expectedPassword) !== null;
}

/** Verified payload reader (signature + expiry + password binding). */
export function readAdminSessionPayload(
    token: string | null,
    secret: string,
    now: number = Date.now(),
    expectedPassword?: string,
): AdminSessionPayload | null {
    return parseVerifiedPayload(token, secret, now, expectedPassword);
}

// ---------------------------------------------------------------------------
// Cookie helpers
// ---------------------------------------------------------------------------

export function readCookie(cookieHeader: string | null, name: string): string | null {
    if (!cookieHeader) return null;
    for (const part of cookieHeader.split(";")) {
        const eq = part.indexOf("=");
        if (eq === -1) continue;
        if (part.slice(0, eq).trim() === name) {
            const value = part.slice(eq + 1).trim();
            try {
                return decodeURIComponent(value);
            } catch {
                return value;
            }
        }
    }
    return null;
}

/**
 * Serializes the session cookie. Path=/ (not /admin) because the seed
 * API lives under /api/admin/* and the browser only sends a cookie to
 * paths under its Path. HttpOnly + SameSite=Lax + the HMAC signature
 * carry the protection; Secure is added in production (HTTPS on Vercel)
 * and omitted on local http://localhost so development login still works.
 */
export function serializeAdminSessionCookie(
    token: string,
    options: { secure: boolean; maxAgeSeconds?: number },
): string {
    const maxAge = options.maxAgeSeconds ?? Math.floor(ADMIN_SESSION_TTL_MS / 1000);
    const parts = [
        `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
        "Path=/",
        `Max-Age=${maxAge}`,
        "HttpOnly",
        "SameSite=Lax",
    ];
    if (options.secure) parts.push("Secure");
    return parts.join("; ");
}

export function serializeClearedAdminSessionCookie(options: { secure: boolean }): string {
    return serializeAdminSessionCookie("", { ...options, maxAgeSeconds: 0 });
}

export function isProduction(env: EnvLike = process.env): boolean {
    return env.NODE_ENV === "production";
}

// ---------------------------------------------------------------------------
// Authorization verdict shared by the proxy and the route handlers
// (defense in depth: the seed route re-checks even though proxy ran).
// ---------------------------------------------------------------------------

export type AdminAuthorization =
    | {
          ok: true;
          actor: string;
          role: AdminSessionPayload["role"];
          jti: string;
          /** admin_users.id for per-user sessions, else null. */
          uid: string | null;
          authKind: "shared" | "user";
      }
    | { ok: false; status: 401 | 503 | 403; error: string };

export function authorizeAdminRequest(
    cookieHeader: string | null,
    env: EnvLike = process.env,
    now: number = Date.now(),
): AdminAuthorization {
    const config = getAdminAuthConfig(env);
    if (!config.configured) {
        return { ok: false, status: 503, error: ADMIN_LOCKED_MESSAGE };
    }
    const token = readCookie(cookieHeader, ADMIN_SESSION_COOKIE);
    const payload = readAdminSessionPayload(token, config.secret, now, config.password);
    if (!payload) {
        return { ok: false, status: 401, error: ADMIN_UNAUTHORIZED_MESSAGE };
    }
    return {
        ok: true,
        actor: payload.actor,
        role: payload.role,
        jti: payload.jti,
        uid: payload.uid ?? null,
        authKind: payload.auth === "user" ? "user" : "shared",
    };
}

// ---------------------------------------------------------------------------
// Safe post-login redirect target (open-redirect guard)
// ---------------------------------------------------------------------------

/**
 * Only same-site dashboard paths are allowed as `next`: /admin itself or
 * a path under it, never the login page, never protocol-relative
 * (//evil.example), absolute URLs, or backslash tricks.
 */
export function safeAdminNextPath(value: string | null | undefined): string {
    const fallback = "/admin";
    if (!value || value.length > 512) return fallback;
    if (value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return fallback;
    const pathname = value.split(/[?#]/, 1)[0];
    if (pathname !== "/admin" && !pathname.startsWith("/admin/")) return fallback;
    if (pathname === "/admin/login" || pathname.startsWith("/admin/login/")) return fallback;
    return value;
}

// ---------------------------------------------------------------------------
// Login rate limit (in-memory, per IP)
// ---------------------------------------------------------------------------

export type LoginRateLimitVerdict = { allowed: true } | { allowed: false; retryAfterMs: number };

export type LoginRateLimiter = {
    check: (key: string, now?: number) => LoginRateLimitVerdict;
    recordFailure: (key: string, now?: number) => void;
    recordSuccess: (key: string) => void;
};

/**
 * Fixed-window limiter: after `maxFailures` failed logins inside
 * `windowMs`, further attempts from the same key are refused until the
 * window ends. A successful login clears the key.
 *
 * This in-memory version is now only the no-database fallback: when
 * DATABASE_URL is configured the login route counts failures
 * atomically in Postgres (rate_limit_counters, session-store.ts), so
 * serverless instances share one counter. Without a database each
 * instance still counts separately — documented in
 * docs/ADMIN_SECURITY.md.
 */
export function createLoginRateLimiter(options?: {
    maxFailures?: number;
    windowMs?: number;
}): LoginRateLimiter {
    const maxFailures = options?.maxFailures ?? 5;
    const windowMs = options?.windowMs ?? 15 * 60 * 1000;
    const attempts = new Map<string, { count: number; windowStart: number }>();

    function prune(now: number) {
        // Keep the map bounded even under a spray of distinct IPs.
        if (attempts.size < 1000) return;
        for (const [key, entry] of attempts) {
            if (now - entry.windowStart >= windowMs) attempts.delete(key);
        }
        // Never clear everything: that would hand every attacker a
        // fresh budget. Evict the oldest windows instead.
        if (attempts.size >= 1000) {
            const oldest = [...attempts.entries()]
                .sort((a, b) => a[1].windowStart - b[1].windowStart)
                .slice(0, attempts.size - 999);
            for (const [key] of oldest) attempts.delete(key);
        }
    }

    return {
        check(key, now = Date.now()) {
            const entry = attempts.get(key);
            if (!entry || now - entry.windowStart >= windowMs) return { allowed: true };
            if (entry.count < maxFailures) return { allowed: true };
            return { allowed: false, retryAfterMs: entry.windowStart + windowMs - now };
        },
        recordFailure(key, now = Date.now()) {
            prune(now);
            const entry = attempts.get(key);
            if (!entry || now - entry.windowStart >= windowMs) {
                attempts.set(key, { count: 1, windowStart: now });
            } else {
                entry.count += 1;
            }
        },
        recordSuccess(key) {
            attempts.delete(key);
        },
    };
}

/** Shared limiter instance for the login route (one per server process). */
export const adminLoginRateLimiter = createLoginRateLimiter();

export function adminRateLimitMessage(retryAfterMs: number): string {
    const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
    return `محاولات دخول كتيرة غلط. استنى حوالي ${minutes} دقيقة وحاول مرة أخرى.`;
}

/**
 * Best-effort client IP for rate limiting. On Vercel the platform sets
 * x-forwarded-for itself, so the first entry is the real client; behind
 * an untrusted proxy this header could be spoofed (documented limit).
 */
export function getClientIp(headers: Headers): string {
    const forwarded = headers.get("x-forwarded-for");
    if (forwarded) {
        const first = forwarded.split(",")[0]?.trim();
        if (first) return first;
    }
    return headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * CSRF belt-and-braces for the login/logout POSTs (SameSite=Lax already
 * blocks cross-site POST cookies): when the browser sends Origin (or
 * Referer), its host must match the Host header. Requests with neither
 * header (non-browser clients) are allowed — they cannot ride a
 * victim's cookie anyway.
 */
export function isSameOriginRequest(headers: Headers): boolean {
    const host = headers.get("host");
    const origin = headers.get("origin") ?? headers.get("referer");
    if (!origin || !host) return true;
    try {
        return new URL(origin).host === host;
    } catch {
        return false;
    }
}
