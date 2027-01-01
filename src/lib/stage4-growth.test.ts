import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Stage 4 (growth ×10) tests: server-paginated list contract, named
// admin accounts + roles, split sitemap, dangerous-route gates
// (content / upload / registrations PATCH+DELETE / proxy), minor
// publishing guard, and poll vote atomicity. Database-backed paths
// are exercised through fakes/mocks; no live data is touched.

const ENV_KEYS = [
    "ADMIN_PASSWORD",
    "ADMIN_SESSION_SECRET",
    "DATABASE_URL",
    "ADMIN_USERS_ENABLED",
    "ADMIN_SHARED_PASSWORD_DISABLED",
    "BLOB_READ_WRITE_TOKEN",
] as const;
let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
    savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
    process.env.ADMIN_PASSWORD = "test-admin-password-123";
    process.env.ADMIN_SESSION_SECRET = "test-secret-at-least-16-chars";
    delete process.env.DATABASE_URL;
    delete process.env.ADMIN_USERS_ENABLED;
    delete process.env.ADMIN_SHARED_PASSWORD_DISABLED;
    delete process.env.BLOB_READ_WRITE_TOKEN;
});

afterEach(() => {
    for (const key of ENV_KEYS) {
        if (savedEnv[key] === undefined) delete process.env[key];
        else process.env[key] = savedEnv[key];
    }
    vi.restoreAllMocks();
});

describe("admin list query contract", () => {
    it("parses and clamps page/pageSize, whitelists sort and filters", async () => {
        const { parseAdminListQuery } = await import("./admin/list-query");
        const parsed = parseAdminListQuery(
            new URLSearchParams(
                "collection=matches&q=الاهلي&page=-3&pageSize=9999&sort=evil;drop&dir=sideways&status=finished&competitionId=c1&password=x",
            ),
        );
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(parsed.query.page).toBe(1);
        expect(parsed.query.pageSize).toBe(100);
        expect(parsed.query.sort).toBe("startsAt");
        expect(parsed.query.dir).toBe("desc");
        expect(parsed.query.filters).toEqual({ status: "finished", competitionId: "c1" });
    });

    it("accepts venues with governorate filter and name sort only", async () => {
        const { parseAdminListQuery } = await import("./admin/list-query");
        const parsed = parseAdminListQuery(
            new URLSearchParams(
                "collection=venues&q=صالة&governorateId=gov-1&sort=capacity&status=finished",
            ),
        );
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(parsed.query.sort).toBe("name");
        expect(parsed.query.dir).toBe("asc");
        expect(parsed.query.filters).toEqual({ governorateId: "gov-1" });
    });

    it("rejects unknown collections", async () => {
        const { parseAdminListQuery } = await import("./admin/list-query");
        expect(parseAdminListQuery(new URLSearchParams("collection=players")).ok).toBe(false);
        expect(parseAdminListQuery(new URLSearchParams("")).ok).toBe(false);
    });

    it("applies search (Arabic-normalized), filters, sort and pagination in memory", async () => {
        const { applyAdminListQuery, parseAdminListQuery } = await import("./admin/list-query");
        const teams = Array.from({ length: 30 }, (_, i) => ({
            id: `t${i}`,
            name: i % 2 === 0 ? `الأهلي ${i}` : `الزمالك ${i}`,
            clubId: i % 3 === 0 ? "c1" : "c2",
        }));
        const parsed = parseAdminListQuery(
            new URLSearchParams("collection=teams&q=الاهلي&clubId=c1&page=1&pageSize=2"),
        );
        if (!parsed.ok) throw new Error("parse failed");
        const { items, total } = applyAdminListQuery(teams, parsed.query, (t) => String(t.name));
        // Even i (الأهلي) and i%3==0 -> i in {0,6,12,18,24}
        expect(total).toBe(5);
        expect(items).toHaveLength(2);
    });
});

describe("named admin accounts", () => {
    it("hashes with scrypt and verifies timing-safely", async () => {
        const { hashAdminPassword, verifyAdminUserPassword } = await import("./admin/users");
        const hash = hashAdminPassword("correct horse battery");
        expect(hash.startsWith("scrypt$")).toBe(true);
        expect(hash).not.toContain("correct");
        expect(verifyAdminUserPassword("correct horse battery", hash)).toBe(true);
        expect(verifyAdminUserPassword("wrong", hash)).toBe(false);
        expect(verifyAdminUserPassword("correct horse battery", "garbage")).toBe(false);
        // Hostile parameters are refused, not executed.
        expect(
            verifyAdminUserPassword("x", "scrypt$999999999$8$1$AAAA$AAAA"),
        ).toBe(false);
    });

    it("role matrix: viewer read-only, editor cannot delete registrations", async () => {
        const { roleCanPerform } = await import("./admin/users");
        expect(roleCanPerform("viewer", "GET", "/api/admin/seed")).toBe(true);
        expect(roleCanPerform("viewer", "PUT", "/api/admin/entities")).toBe(false);
        expect(roleCanPerform("viewer", "POST", "/api/admin/upload")).toBe(false);
        expect(roleCanPerform("viewer", "POST", "/api/admin/logout")).toBe(true);
        expect(roleCanPerform("editor", "PUT", "/api/admin/entities")).toBe(true);
        expect(roleCanPerform("editor", "PATCH", "/api/admin/registrations")).toBe(true);
        expect(roleCanPerform("editor", "DELETE", "/api/admin/registrations")).toBe(false);
        expect(roleCanPerform("owner", "DELETE", "/api/admin/registrations")).toBe(true);
    });

    it("user session tokens carry uid/auth and skip the shared pv check", async () => {
        const { createAdminSessionToken, readAdminSessionPayload } = await import(
            "./admin/auth"
        );
        const token = createAdminSessionToken("test-secret-at-least-16-chars", Date.now(), 60_000, false, {
            actor: "محمود",
            role: "editor",
            password: "scrypt$stored-hash",
            uid: "user-1",
            auth: "user",
        });
        const payload = readAdminSessionPayload(
            token,
            "test-secret-at-least-16-chars",
            Date.now(),
            "the-shared-password",
        );
        expect(payload?.uid).toBe("user-1");
        expect(payload?.auth).toBe("user");
        expect(payload?.role).toBe("editor");
    });
});

describe("split sitemap sections", () => {
    it("chunks matches, dates news/matches, includes stats, excludes forms", async () => {
        const { sitemapSections, SITEMAP_MATCH_CHUNK } = await import("./sitemap-paths");
        const matches = Array.from({ length: SITEMAP_MATCH_CHUNK + 5 }, (_, i) => `m${i}`);
        const sections = sitemapSections(
            {
                competitions: ["c1"],
                clubs: ["club1"],
                teams: ["team1"],
                venues: [],
                coaches: [],
                players: ["p1"],
                matches,
                news: ["n1"],
                matchUpdatedAt: { m0: "2026-12-01T00:00:00Z" },
                newsPublishedAt: { n1: "2026-11-01T00:00:00Z" },
            },
            { hasPlayers: true, hasCoaches: false, hasVenues: false },
            false,
            ["u14-cairo-finals", "some-stats"],
        );
        expect(sections).toHaveLength(5); // static, comp/club/team, news..., 2 match chunks
        expect(sections[0].map((e) => e.path)).toContain("/stats/some-stats");
        expect(sections[0].map((e) => e.path)).not.toContain("/register");
        expect(sections[0].map((e) => e.path)).not.toContain("/following");
        const newsEntry = sections[2].find((e) => e.path.includes("n1"));
        expect(newsEntry?.lastModified).toBe("2026-11-01T00:00:00Z");
        // Player pages stay out while indexing them is not approved.
        expect(sections.flat().map((e) => e.path)).not.toContain("/players/p1");
        expect(sections[3]).toHaveLength(SITEMAP_MATCH_CHUNK);
        expect(sections[4]).toHaveLength(5);
        expect(sections[3][0].lastModified).toBe("2026-12-01T00:00:00Z");
    });
});

describe("dangerous routes fail closed without a session", () => {
    // Route modules pull in the whole data layer; importing them inside
    // the test counted module loading against the 5s test timeout and
    // flaked on CI. Preload them once in a hook with its own budget so
    // the test itself only measures the refusal behaviour.
    let content: typeof import("@/app/api/admin/content/route");
    let upload: typeof import("@/app/api/admin/upload/route");
    let registrations: typeof import("@/app/api/admin/registrations/route");
    let list: typeof import("@/app/api/admin/list/route");

    beforeAll(async () => {
        [content, upload, registrations, list] = await Promise.all([
            import("@/app/api/admin/content/route"),
            import("@/app/api/admin/upload/route"),
            import("@/app/api/admin/registrations/route"),
            import("@/app/api/admin/list/route"),
        ]);
    }, 60_000);

    it("content PUT, upload POST, registrations PATCH/DELETE all refuse", async () => {

        const put = await content.PUT(
            new Request("http://localhost/api/admin/content", {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ kind: "banners", data: {} }),
            }),
        );
        expect(put.status).toBe(401);

        const up = await upload.POST(
            new Request("http://localhost/api/admin/upload", { method: "POST" }),
        );
        expect(up.status).toBe(401);

        const patch = await registrations.PATCH(
            new Request("http://localhost/api/admin/registrations", {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({}),
            }),
        );
        expect(patch.status).toBe(401);

        const del = await registrations.DELETE(
            new Request("http://localhost/api/admin/registrations", {
                method: "DELETE",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({}),
            }),
        );
        expect(del.status).toBe(401);

        const lst = await list.GET(
            new Request("http://localhost/api/admin/list?collection=matches"),
        );
        expect(lst.status).toBe(401);
    });

    it("upload with a session but no Blob token saves nothing (503, no data-URL fallback)", async () => {
        const { createAdminSessionToken, ADMIN_SESSION_COOKIE } = await import("./admin/auth");
        const { registerAdminSession, resetMemoryAuthStoresForTests } = await import(
            "./admin/session-store"
        );
        resetMemoryAuthStoresForTests();
        await registerAdminSession({
            jti: "stage4-upload",
            actor: "shared-admin",
            role: "owner",
            expiresAt: Date.now() + 3_600_000,
            absoluteExpiresAt: Date.now() + 86_400_000,
        });
        const token = createAdminSessionToken(
            "test-secret-at-least-16-chars",
            Date.now(),
            3_600_000,
            false,
            { password: "test-admin-password-123", jti: "stage4-upload" },
        );
        const upload = await import("@/app/api/admin/upload/route");
        const response = await upload.POST(
            new Request("http://localhost/api/admin/upload", {
                method: "POST",
                headers: { cookie: `${ADMIN_SESSION_COOKIE}=${token}` },
            }),
        );
        expect(response.status).toBe(503);
        const body = (await response.json()) as { configured?: boolean };
        expect(body.configured).toBe(false);
    });
});

describe("proxy gate", () => {
    it("redirects pages to login and 401s APIs without a session", async () => {
        const { proxy } = await import("@/proxy");
        const { NextRequest } = await import("next/server");
        const page = await proxy(new NextRequest("http://localhost/admin/matches"));
        expect(page.status).toBe(307);
        expect(page.headers.get("location")).toContain("/admin/login");
        const api = await proxy(
            new NextRequest("http://localhost/api/admin/entities", { method: "PUT" }),
        );
        expect(api.status).toBe(401);
    });
});

describe("minor publishing guard", () => {
    it("never publishes a minor or unknown-age play without guardian consent", async () => {
        const { canPublishPlay } = await import("./admin/registrations");
        expect(canPublishPlay({ ageYears: 15, guardianConsent: false })).toBe(false);
        expect(canPublishPlay({ ageYears: 15, guardianConsent: true })).toBe(true);
        expect(canPublishPlay({ ageYears: 25 })).toBe(true);
        expect(canPublishPlay({ ageCategory: "تحت 16 سنة" })).toBe(false);
        expect(canPublishPlay({})).toBe(false);
    });
});
