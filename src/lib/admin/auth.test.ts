import { describe, expect, it } from "vitest";
import {
    ADMIN_LOCKED_MESSAGE,
    ADMIN_SESSION_COOKIE,
    adminRateLimitMessage,
    authorizeAdminRequest,
    ADMIN_REMEMBER_TTL_MS,
    createAdminSessionToken,
    readAdminSessionPayload,
    createLoginRateLimiter,
    getAdminAuthConfig,
    getClientIp,
    isSameOriginRequest,
    readCookie,
    safeAdminNextPath,
    serializeAdminSessionCookie,
    serializeClearedAdminSessionCookie,
    verifyAdminPassword,
    verifyAdminSessionToken,
} from "./auth";

// Clearly fake test-only values — never real credentials.
const TEST_PASSWORD = "test-only-password-not-real";
const TEST_SECRET = "test-only-secret-0123456789abcdef";
const TEST_ENV = { ADMIN_PASSWORD: TEST_PASSWORD, ADMIN_SESSION_SECRET: TEST_SECRET };
const NOW = 1_800_000_000_000;

describe("getAdminAuthConfig (fail closed)", () => {
    it("is configured only when both variables are set and long enough", () => {
        expect(getAdminAuthConfig(TEST_ENV)).toEqual({
            configured: true,
            password: TEST_PASSWORD,
            secret: TEST_SECRET,
            actor: "shared-admin",
            role: "owner",
        });
    });

    it("locks when both variables are missing", () => {
        expect(getAdminAuthConfig({})).toEqual({
            configured: false,
            missing: ["ADMIN_PASSWORD", "ADMIN_SESSION_SECRET"],
        });
    });

    it("locks when only one variable is set", () => {
        expect(getAdminAuthConfig({ ADMIN_PASSWORD: TEST_PASSWORD })).toEqual({
            configured: false,
            missing: ["ADMIN_SESSION_SECRET"],
        });
        expect(getAdminAuthConfig({ ADMIN_SESSION_SECRET: TEST_SECRET })).toEqual({
            configured: false,
            missing: ["ADMIN_PASSWORD"],
        });
    });

    it("locks on empty or too-short values", () => {
        expect(
            getAdminAuthConfig({ ADMIN_PASSWORD: "", ADMIN_SESSION_SECRET: TEST_SECRET })
                .configured,
        ).toBe(false);
        expect(
            getAdminAuthConfig({ ADMIN_PASSWORD: "short", ADMIN_SESSION_SECRET: TEST_SECRET })
                .configured,
        ).toBe(false);
        expect(
            getAdminAuthConfig({ ADMIN_PASSWORD: TEST_PASSWORD, ADMIN_SESSION_SECRET: "short" })
                .configured,
        ).toBe(false);
    });
});

describe("verifyAdminPassword", () => {
    it("accepts the exact password", () => {
        expect(verifyAdminPassword(TEST_PASSWORD, TEST_PASSWORD)).toBe(true);
    });

    it("rejects wrong, empty, prefix and different-length candidates", () => {
        expect(verifyAdminPassword("wrong-password", TEST_PASSWORD)).toBe(false);
        expect(verifyAdminPassword("", TEST_PASSWORD)).toBe(false);
        expect(verifyAdminPassword(TEST_PASSWORD.slice(0, -1), TEST_PASSWORD)).toBe(false);
        expect(verifyAdminPassword(`${TEST_PASSWORD}x`, TEST_PASSWORD)).toBe(false);
    });
});

describe("admin session token", () => {
    it("round-trips a freshly created token", () => {
        const token = createAdminSessionToken(TEST_SECRET, NOW);
        expect(verifyAdminSessionToken(token, TEST_SECRET, NOW)).toBe(true);
        expect(verifyAdminSessionToken(token, TEST_SECRET, NOW + 60_000)).toBe(true);
    });

    it("rejects an expired token", () => {
        const token = createAdminSessionToken(TEST_SECRET, NOW, 1000);
        expect(verifyAdminSessionToken(token, TEST_SECRET, NOW + 1001)).toBe(false);
    });

    it("rejects a token verified with a different secret (rotation kills sessions)", () => {
        const token = createAdminSessionToken(TEST_SECRET, NOW);
        expect(verifyAdminSessionToken(token, "another-test-secret-0123456789", NOW)).toBe(false);
    });

    it("rejects tampered payload and tampered signature", () => {
        const token = createAdminSessionToken(TEST_SECRET, NOW);
        const [payload, signature] = token.split(".");
        const forgedPayload = Buffer.from(
            JSON.stringify({ v: 1, iat: NOW, exp: NOW + 999_999_999, jti: "x" }),
            "utf8",
        ).toString("base64url");
        expect(verifyAdminSessionToken(`${forgedPayload}.${signature}`, TEST_SECRET, NOW)).toBe(
            false,
        );
        expect(verifyAdminSessionToken(`${payload}.${signature}x`, TEST_SECRET, NOW)).toBe(false);
        expect(verifyAdminSessionToken(`${payload}.`, TEST_SECRET, NOW)).toBe(false);
    });

    it("rejects malformed tokens", () => {
        for (const bad of [null, undefined, "", "abc", "a.b.c", ".", ".."]) {
            expect(verifyAdminSessionToken(bad, TEST_SECRET, NOW)).toBe(false);
        }
    });
});

describe("authorizeAdminRequest", () => {
    it("returns 503 with the Arabic locked message when unconfigured, even with a cookie", () => {
        const token = createAdminSessionToken(TEST_SECRET, NOW);
        const verdict = authorizeAdminRequest(`${ADMIN_SESSION_COOKIE}=${token}`, {}, NOW);
        expect(verdict).toEqual({ ok: false, status: 503, error: ADMIN_LOCKED_MESSAGE });
    });

    it("returns 401 without a cookie or with a bogus one", () => {
        expect(authorizeAdminRequest(null, TEST_ENV, NOW)).toMatchObject({
            ok: false,
            status: 401,
        });
        expect(authorizeAdminRequest(`${ADMIN_SESSION_COOKIE}=bogus`, TEST_ENV, NOW)).toMatchObject(
            { ok: false, status: 401 },
        );
    });

    it("accepts a valid session cookie among other cookies", () => {
        const token = createAdminSessionToken(TEST_SECRET, NOW, undefined, false, {
            password: TEST_PASSWORD,
            actor: "shared-admin",
        });
        expect(
            authorizeAdminRequest(`other=1; ${ADMIN_SESSION_COOKIE}=${token}; x=y`, TEST_ENV, NOW),
        ).toMatchObject({ ok: true, actor: "shared-admin", role: "owner" });
    });

    it("returns 401 for an expired session", () => {
        const token = createAdminSessionToken(TEST_SECRET, NOW - 13 * 60 * 60 * 1000);
        expect(
            authorizeAdminRequest(`${ADMIN_SESSION_COOKIE}=${token}`, TEST_ENV, NOW),
        ).toMatchObject({ ok: false, status: 401 });
    });
});

describe("session cookie serialization", () => {
    it("is httpOnly, SameSite=Lax, Path=/ and Secure in production", () => {
        const cookie = serializeAdminSessionCookie("tok", { secure: true });
        expect(cookie).toContain(`${ADMIN_SESSION_COOKIE}=tok`);
        expect(cookie).toContain("Path=/");
        expect(cookie).toContain("HttpOnly");
        expect(cookie).toContain("SameSite=Lax");
        expect(cookie).toContain("Secure");
        expect(cookie).toContain("Max-Age=43200");
    });

    it("omits Secure outside production so local http login works", () => {
        expect(serializeAdminSessionCookie("tok", { secure: false })).not.toContain("Secure");
    });

    it("clears the cookie on logout with Max-Age=0 and the same attributes", () => {
        const cookie = serializeClearedAdminSessionCookie({ secure: true });
        expect(cookie).toContain(`${ADMIN_SESSION_COOKIE}=;`);
        expect(cookie).toContain("Max-Age=0");
        expect(cookie).toContain("Path=/");
        expect(cookie).toContain("HttpOnly");
    });

    it("readCookie finds the value and ignores lookalike names", () => {
        expect(readCookie(`a=1; ${ADMIN_SESSION_COOKIE}=v%20x; b=2`, ADMIN_SESSION_COOKIE)).toBe(
            "v x",
        );
        expect(readCookie(`${ADMIN_SESSION_COOKIE}_extra=v`, ADMIN_SESSION_COOKIE)).toBeNull();
        expect(readCookie(null, ADMIN_SESSION_COOKIE)).toBeNull();
    });
});

describe("safeAdminNextPath (open-redirect guard)", () => {
    it("keeps dashboard paths, including query strings", () => {
        expect(safeAdminNextPath("/admin")).toBe("/admin");
        expect(safeAdminNextPath("/admin/matches")).toBe("/admin/matches");
        expect(safeAdminNextPath("/admin/news?tab=draft")).toBe("/admin/news?tab=draft");
    });

    it("falls back to /admin for anything else", () => {
        const bad = [
            null,
            undefined,
            "",
            "/",
            "/matches",
            "/administrator",
            "/admin/login",
            "/admin/login?next=/admin",
            "//evil.example/admin",
            "https://evil.example/admin",
            "http://evil.example",
            "/admin\\@evil.example",
            "\\\\evil.example",
            "javascript:alert(1)",
            "/admin\nSet-Cookie: x",
        ];
        for (const value of bad) {
            expect(safeAdminNextPath(value)).toBe("/admin");
        }
    });
});

describe("login rate limiter", () => {
    it("allows up to the failure budget, then blocks with a retry delay", () => {
        const limiter = createLoginRateLimiter({ maxFailures: 5, windowMs: 15 * 60_000 });
        for (let i = 0; i < 5; i += 1) {
            expect(limiter.check("1.2.3.4", NOW).allowed).toBe(true);
            limiter.recordFailure("1.2.3.4", NOW);
        }
        const verdict = limiter.check("1.2.3.4", NOW + 60_000);
        expect(verdict.allowed).toBe(false);
        if (!verdict.allowed) expect(verdict.retryAfterMs).toBe(14 * 60_000);
    });

    it("unblocks after the window passes", () => {
        const limiter = createLoginRateLimiter({ maxFailures: 2, windowMs: 60_000 });
        limiter.recordFailure("ip", NOW);
        limiter.recordFailure("ip", NOW);
        expect(limiter.check("ip", NOW + 59_000).allowed).toBe(false);
        expect(limiter.check("ip", NOW + 60_000).allowed).toBe(true);
    });

    it("tracks keys independently and a success clears the key", () => {
        const limiter = createLoginRateLimiter({ maxFailures: 1, windowMs: 60_000 });
        limiter.recordFailure("ip-a", NOW);
        expect(limiter.check("ip-a", NOW).allowed).toBe(false);
        expect(limiter.check("ip-b", NOW).allowed).toBe(true);
        limiter.recordSuccess("ip-a");
        expect(limiter.check("ip-a", NOW).allowed).toBe(true);
    });

    it("formats an Arabic wait message", () => {
        expect(adminRateLimitMessage(14 * 60_000)).toContain("14");
        expect(adminRateLimitMessage(1)).toContain("1");
    });
});

describe("request helpers", () => {
    it("getClientIp prefers the first x-forwarded-for entry", () => {
        expect(getClientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("1.2.3.4");
        expect(getClientIp(new Headers({ "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
        expect(getClientIp(new Headers())).toBe("unknown");
    });

    it("isSameOriginRequest accepts same host and header-less requests only", () => {
        expect(
            isSameOriginRequest(
                new Headers({ host: "example.com", origin: "https://example.com" }),
            ),
        ).toBe(true);
        expect(
            isSameOriginRequest(
                new Headers({ host: "example.com", origin: "https://evil.example" }),
            ),
        ).toBe(false);
        expect(isSameOriginRequest(new Headers({ host: "example.com" }))).toBe(true);
        expect(isSameOriginRequest(new Headers({ host: "example.com", origin: "not a url" }))).toBe(
            false,
        );
    });
});

describe("remember this device (sliding 3-day inactivity)", () => {
    it("remember token lives 3 days and reports remember=true", () => {
        const token = createAdminSessionToken(TEST_SECRET, NOW, ADMIN_REMEMBER_TTL_MS, true);
        const payload = readAdminSessionPayload(token, TEST_SECRET, NOW + 2 * 24 * 3600_000);
        expect(payload?.remember).toBe(true);
        expect(payload?.exp).toBe(NOW + ADMIN_REMEMBER_TTL_MS);
    });
    it("expires after 3 days without renewal, plain session is not remembered", () => {
        const token = createAdminSessionToken(TEST_SECRET, NOW, ADMIN_REMEMBER_TTL_MS, true);
        expect(
            readAdminSessionPayload(token, TEST_SECRET, NOW + ADMIN_REMEMBER_TTL_MS + 1),
        ).toBeNull();
        const plain = createAdminSessionToken(TEST_SECRET, NOW);
        expect(readAdminSessionPayload(plain, TEST_SECRET, NOW)?.remember).toBe(false);
    });
});
