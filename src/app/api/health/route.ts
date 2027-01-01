import { sql } from "drizzle-orm";
import { connection } from "next/server";

import { getDb, hasDatabaseUrl } from "@/db";
import { getAdminAuthConfig } from "@/lib/admin/auth";
import { logSafeError } from "@/lib/server/safe-log";

// GET /api/health — minimal liveness/readiness probe for uptime and
// quota monitoring. Public but deliberately content-free: booleans and
// a status word only — no versions, hosts, counts of personal data, or
// error messages. 200 when the app can serve (database reachable if
// configured, migrations applied, admin gate configured), 503 when a
// configured dependency is down so monitors actually alert.

const REQUIRED_TABLES = [
    "admin_sessions",
    "rate_limit_counters",
    "stats_pages",
    "banner_overrides",
    "poll_votes",
    "weekly_attendance",
] as const;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            promise,
            new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error("health timeout")), ms);
            }),
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export async function GET() {
    // Never prerender/cache a health probe.
    await connection();
    const databaseConfigured = hasDatabaseUrl();
    const adminConfigured = getAdminAuthConfig().configured;
    let databaseReachable: boolean | null = null;
    let migrationsApplied: boolean | null = null;

    if (databaseConfigured) {
        try {
            const result = (await withTimeout(
                getDb().execute(sql`
                    SELECT count(*)::int AS present
                    FROM information_schema.tables
                    WHERE table_schema = 'public'
                      AND table_name IN (${sql.join(
                          REQUIRED_TABLES.map((t) => sql`${t}`),
                          sql`, `,
                      )})
                `),
                4000,
            )) as unknown as { rows: { present: number }[] };
            databaseReachable = true;
            migrationsApplied = (result.rows[0]?.present ?? 0) === REQUIRED_TABLES.length;
        } catch (error) {
            logSafeError("health database check failed", error);
            databaseReachable = false;
            migrationsApplied = false;
        }
    }

    const ok =
        adminConfigured &&
        (!databaseConfigured || (databaseReachable === true && migrationsApplied === true));

    return Response.json(
        {
            status: ok ? "ok" : "degraded",
            databaseConfigured,
            databaseReachable,
            migrationsApplied,
            adminConfigured,
            time: new Date().toISOString(),
        },
        {
            status: ok ? 200 : 503,
            headers: { "Cache-Control": "no-store" },
        },
    );
}
