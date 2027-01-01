import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DELETE, PUT } from "@/app/api/admin/entities/route";
import { GET } from "@/app/api/admin/seed/route";
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from "./auth";
import { registerAdminSession, resetMemoryAuthStoresForTests } from "./session-store";

// Route-level tests for Stage 2 without a database: the gate must fail
// closed (401/503), local mode must be announced honestly, and writes
// without DATABASE_URL must refuse instead of pretending to save.

const SECRET = "test-secret-at-least-16-chars";
const TEST_ADMIN_PASSWORD = "test-password-123";
const TEST_JTI = "test-jti-admin-api";
const ENV_KEYS = ["ADMIN_PASSWORD", "ADMIN_SESSION_SECRET", "DATABASE_URL"] as const;
let savedEnv: Record<string, string | undefined> = {};

beforeEach(async () => {
    resetMemoryAuthStoresForTests();
    await registerAdminSession({
        jti: TEST_JTI,
        actor: "shared-admin",
        role: "owner",
        expiresAt: Date.now() + 60 * 60 * 1000,
        absoluteExpiresAt: Date.now() + 24 * 60 * 60 * 1000,
    });
    savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
    process.env.ADMIN_PASSWORD = TEST_ADMIN_PASSWORD;
    process.env.ADMIN_SESSION_SECRET = SECRET;
    delete process.env.DATABASE_URL;
});

afterEach(() => {
    for (const key of ENV_KEYS) {
        if (savedEnv[key] === undefined) delete process.env[key];
        else process.env[key] = savedEnv[key];
    }
});

function authedHeaders(extra: Record<string, string> = {}): HeadersInit {
    return {
        cookie: `${ADMIN_SESSION_COOKIE}=${createAdminSessionToken(SECRET, Date.now(), undefined, false, { password: TEST_ADMIN_PASSWORD, jti: TEST_JTI })}`,
        ...extra,
    };
}

function putRequest(body: unknown, headers: HeadersInit = authedHeaders()) {
    return new Request("http://localhost/api/admin/entities", {
        method: "PUT",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
    });
}

describe("GET /api/admin/seed", () => {
    it("announces local mode with the snapshot when no DATABASE_URL", async () => {
        const response = await GET(
            new Request("http://localhost/api/admin/seed", {
                headers: authedHeaders(),
            }),
        );
        expect(response.status).toBe(200);
        const payload = await response.json();
        expect(payload.mode).toBe("local");
        expect(Array.isArray(payload.dataset.clubs)).toBe(true);
        expect(payload.activity).toEqual([]);
    });

    it("refuses without a session", async () => {
        const response = await GET(new Request("http://localhost/api/admin/seed"));
        expect(response.status).toBe(401);
    });

    it("stays locked (503) when the admin gate is not configured", async () => {
        delete process.env.ADMIN_PASSWORD;
        const response = await GET(
            new Request("http://localhost/api/admin/seed", {
                headers: authedHeaders(),
            }),
        );
        expect(response.status).toBe(503);
    });
});

describe("PUT/DELETE /api/admin/entities", () => {
    it("refuses writes in local mode instead of pretending to save", async () => {
        const response = await PUT(
            putRequest({
                collection: "clubs",
                entity: { id: "c1", slug: "c1", name: "نادي" },
                label: "نادي",
            }),
        );
        expect(response.status).toBe(503);
        const payload = await response.json();
        expect(payload.error).toContain("الوضع المحلي");
    });

    it("refuses without a session", async () => {
        const response = await PUT(putRequest({ collection: "clubs", entity: {}, label: "x" }, {}));
        expect(response.status).toBe(401);
    });

    it("refuses cross-origin writes", async () => {
        const response = await DELETE(
            new Request("http://localhost/api/admin/entities", {
                method: "DELETE",
                headers: {
                    "content-type": "application/json",
                    host: "localhost",
                    origin: "https://evil.example",
                    ...authedHeaders(),
                },
                body: JSON.stringify({ collection: "clubs", id: "c1", label: "x" }),
            }),
        );
        expect(response.status).toBe(403);
    });
});
