import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as login } from "@/app/api/admin/login/route";
import { POST as logout } from "@/app/api/admin/logout/route";
import { buildBackup, validateBackup } from "@/lib/server/backup-core";
import { safeErrorInfo } from "@/lib/server/safe-log";
import { readStatsPages } from "@/lib/stats-pages";

import {
    ADMIN_ABSOLUTE_TTL_MS,
    ADMIN_REMEMBER_TTL_MS,
    ADMIN_SESSION_COOKIE,
    authorizeAdminRequest,
    createAdminSessionToken,
    getAdminAuthConfig,
    readAdminSessionPayload,
    verifyAdminSessionToken,
} from "./auth";
import { parseAdminEntity } from "./entity-schemas";
import {
    authorizeAdminRequestFull,
    consumeRateLimit,
    registerAdminSession,
    resetMemoryAuthStoresForTests,
    revokeAdminSession,
} from "./session-store";

// Stage 1 (2026-12-31) regression tests for the dangerous fixes:
// revocable sessions, absolute renewal cap, password-change
// invalidation, atomic rate limit, log sanitisation, data-URL refusal,
// backup checksum, migration coverage, stats deletion staying deleted.

const SECRET = "stage1-test-secret-0123456789abcdef";
const PASSWORD = "stage1-test-password-long";
const NOW = 1_800_000_000_000;
const ENV = { ADMIN_PASSWORD: PASSWORD, ADMIN_SESSION_SECRET: SECRET };

describe("password policy", () => {
    it("locks an 11-character password (minimum is now 12)", () => {
        expect(
            getAdminAuthConfig({ ADMIN_PASSWORD: "12345678901", ADMIN_SESSION_SECRET: SECRET })
                .configured,
        ).toBe(false);
        expect(getAdminAuthConfig(ENV).configured).toBe(true);
    });
});

describe("session binding and absolute cap", () => {
    it("changing the password invalidates previously issued tokens", () => {
        const token = createAdminSessionToken(SECRET, NOW, undefined, false, {
            password: PASSWORD,
        });
        expect(verifyAdminSessionToken(token, SECRET, NOW, PASSWORD)).toBe(true);
        expect(verifyAdminSessionToken(token, SECRET, NOW, "a-different-password")).toBe(false);
        const verdict = authorizeAdminRequest(
            `${ADMIN_SESSION_COOKIE}=${token}`,
            {
                ADMIN_PASSWORD: "a-different-password",
                ADMIN_SESSION_SECRET: SECRET,
            },
            NOW,
        );
        expect(verdict.ok).toBe(false);
    });

    it("remember-device renewal is clamped to the absolute cap and dies there", () => {
        const issued = createAdminSessionToken(SECRET, NOW, ADMIN_REMEMBER_TTL_MS, true, {
            password: PASSWORD,
            jti: "cap-jti",
            issuedAt: NOW,
            absoluteExpiresAt: NOW + ADMIN_ABSOLUTE_TTL_MS,
        });
        const first = readAdminSessionPayload(issued, SECRET, NOW, PASSWORD)!;
        // Renew one day before the cap: sliding expiry must clamp.
        const renewAt = NOW + ADMIN_ABSOLUTE_TTL_MS - 24 * 60 * 60 * 1000;
        const renewed = createAdminSessionToken(SECRET, renewAt, ADMIN_REMEMBER_TTL_MS, true, {
            password: PASSWORD,
            jti: first.jti,
            issuedAt: first.iat,
            absoluteExpiresAt: first.abs,
        });
        const renewedPayload = readAdminSessionPayload(renewed, SECRET, renewAt, PASSWORD)!;
        expect(renewedPayload.exp).toBe(NOW + ADMIN_ABSOLUTE_TTL_MS);
        expect(renewedPayload.jti).toBe("cap-jti");
        // Past the cap the renewed copy is dead, however fresh it looks.
        expect(
            verifyAdminSessionToken(renewed, SECRET, NOW + ADMIN_ABSOLUTE_TTL_MS + 1, PASSWORD),
        ).toBe(false);
    });
});

describe("session registry revocation (in-memory fallback)", () => {
    beforeEach(() => resetMemoryAuthStoresForTests());

    it("logout revocation kills the token; unknown tokens are refused", async () => {
        const token = createAdminSessionToken(SECRET, Date.now(), undefined, false, {
            password: PASSWORD,
            jti: "revoke-me",
        });
        const cookie = `${ADMIN_SESSION_COOKIE}=${token}`;
        // Not registered yet: refused even though the signature is valid.
        process.env.ADMIN_PASSWORD = PASSWORD;
        process.env.ADMIN_SESSION_SECRET = SECRET;
        expect((await authorizeAdminRequestFull(cookie)).ok).toBe(false);
        await registerAdminSession({
            jti: "revoke-me",
            actor: "shared-admin",
            role: "owner",
            expiresAt: Date.now() + 60_000,
            absoluteExpiresAt: Date.now() + 120_000,
        });
        expect((await authorizeAdminRequestFull(cookie)).ok).toBe(true);
        await revokeAdminSession("revoke-me");
        const after = await authorizeAdminRequestFull(cookie);
        expect(after.ok).toBe(false);
        if (!after.ok) expect(after.status).toBe(401);
    });
});

describe("atomic rate limit (in-memory fallback)", () => {
    beforeEach(() => resetMemoryAuthStoresForTests());

    it("blocks after the budget and reports a retry delay", async () => {
        const options = { maxAttempts: 3, windowMs: 60_000 };
        for (let i = 0; i < 3; i++) {
            expect(await consumeRateLimit("test", "1.2.3.4", options, NOW)).toEqual({
                allowed: true,
            });
        }
        const blocked = await consumeRateLimit("test", "1.2.3.4", options, NOW + 1000);
        expect(blocked).not.toBe("unavailable");
        if (blocked !== "unavailable" && !blocked.allowed) {
            expect(blocked.retryAfterMs).toBeGreaterThan(0);
        } else {
            throw new Error("expected the 4th attempt to be blocked");
        }
        // A different key is unaffected; the window resets.
        expect(await consumeRateLimit("test", "5.6.7.8", options, NOW)).toEqual({ allowed: true });
        expect(await consumeRateLimit("test", "1.2.3.4", options, NOW + 61_000)).toEqual({
            allowed: true,
        });
    });
});

describe("login/logout routes end to end (no database)", () => {
    const saved = { ...process.env };
    beforeEach(() => {
        resetMemoryAuthStoresForTests();
        process.env.ADMIN_PASSWORD = PASSWORD;
        process.env.ADMIN_SESSION_SECRET = SECRET;
        delete process.env.DATABASE_URL;
    });
    afterEach(() => {
        process.env = { ...saved };
    });

    function loginRequest(password: string) {
        return new Request("http://localhost/api/admin/login", {
            method: "POST",
            headers: { "content-type": "application/json", host: "localhost" },
            body: JSON.stringify({ password, remember: true }),
        });
    }

    it("issues a registered session and logout revokes every copy", async () => {
        const response = await login(loginRequest(PASSWORD));
        expect(response.status).toBe(200);
        const setCookie = response.headers.get("set-cookie") ?? "";
        const cookie = setCookie.split(";")[0];
        expect(cookie.startsWith(`${ADMIN_SESSION_COOKIE}=`)).toBe(true);
        expect((await authorizeAdminRequestFull(cookie)).ok).toBe(true);

        const out = await logout(
            new Request("http://localhost/api/admin/logout", {
                method: "POST",
                headers: { cookie, host: "localhost" },
            }),
        );
        expect(out.status).toBe(200);
        // The copied token is now dead server-side.
        expect((await authorizeAdminRequestFull(cookie)).ok).toBe(false);
    });

    it("rate limits repeated wrong passwords with 429", async () => {
        let lastStatus = 0;
        for (let i = 0; i < 7; i++) {
            lastStatus = (await login(loginRequest("wrong-password-here"))).status;
        }
        expect(lastStatus).toBe(429);
    });
});

describe("safe error logging", () => {
    it("never exposes the message (query parameters) — name and code only", () => {
        const error = Object.assign(
            new Error("insert into play_registrations values ('قاصر', '01001234567')"),
            { code: "23505" },
        );
        const info = safeErrorInfo(error);
        expect(info).toEqual({ name: "Error", code: "23505" });
        expect(JSON.stringify(info)).not.toContain("01001234567");
    });
});

describe("data URL refusal", () => {
    it("entity validation rejects data URLs and accepts https URLs", () => {
        const base = { id: "c1", slug: "club-x", name: "نادي" };
        expect(
            parseAdminEntity("clubs", { ...base, logoUrl: "data:image/webp;base64,UklGRg==" }).ok,
        ).toBe(false);
        expect(
            parseAdminEntity("clubs", { ...base, logoUrl: "https://example.com/logo.webp" }).ok,
        ).toBe(true);
    });
});

describe("backup checksum", () => {
    it("detects a tampered backup and accepts an intact one", () => {
        const document = buildBackup({ clubs: [{ id: "c1" }] }, "2026-12-31T00:00:00.000Z");
        expect(validateBackup(document).ok).toBe(true);
        const tampered = {
            ...document,
            tables: { clubs: [{ id: "c1" }, { id: "injected" }] },
        };
        expect(validateBackup(tampered).ok).toBe(false);
    });
});

describe("stats deletion stays deleted (local fallback)", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("an explicitly saved empty list does not resurrect the seed", () => {
        vi.stubGlobal("window", {
            localStorage: {
                getItem: () => "[]",
                setItem: () => undefined,
                removeItem: () => undefined,
            },
        });
        expect(readStatsPages()).toEqual([]);
    });
});

describe("migration coverage", () => {
    it("every schema table has an idempotent CREATE TABLE in the migrations", () => {
        const root = process.cwd();
        const schema = readFileSync(join(root, "src/db/schema.ts"), "utf8");
        const tableNames = [...schema.matchAll(/pgTable\(\s*"([a-z_]+)"/g)].map((m) => m[1]);
        expect(tableNames.length).toBeGreaterThanOrEqual(34);
        const migrationSql = readdirSync(join(root, "drizzle"))
            .filter((f) => f.endsWith(".sql"))
            .map((f) => readFileSync(join(root, "drizzle", f), "utf8"))
            .join("\n");
        for (const name of tableNames) {
            expect(migrationSql, `missing migration for ${name}`).toContain(
                `CREATE TABLE IF NOT EXISTS "${name}"`,
            );
        }
        expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS "actor_label"');
        // No unguarded CREATE TABLE remains (safe on the push-created DB).
        expect(migrationSql).not.toMatch(/CREATE TABLE "/);
    });
});
