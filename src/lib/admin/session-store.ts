// Server-side admin session registry + shared login rate limit.
//
// SERVER ONLY. When DATABASE_URL is configured, issued session jtis
// (hashed) live in admin_sessions and login failures are counted
// atomically in rate_limit_counters, so:
//   - logout revokes the session everywhere, not just this browser;
//   - every renewed "remember device" copy shares one jti, so one
//     revocation kills them all;
//   - serverless instances share one failure counter (no per-process
//     reset / spray bypass).
// Changing ADMIN_PASSWORD additionally invalidates tokens via the pv
// fingerprint in auth.ts, with no database round-trip.
//
// Without a database (local-overlay demo mode) the same semantics are
// kept in process memory and the docs say so honestly: revocation then
// only covers this process. With a database configured but the
// migration not applied yet, checks FAIL CLOSED (dashboard locked with
// an actionable message) rather than silently issuing unrevocable
// sessions — apply migrations before deploying this code.

import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";

import { getDb, hasDatabaseUrl } from "@/db";
import { adminUsers, auditLog } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
    ADMIN_SESSION_COOKIE,
    adminPasswordFingerprint,
    authorizeAdminRequest,
    getAdminAuthConfig,
    readAdminSessionPayload,
    readCookie,
    type AdminAuthorization,
} from "./auth";
import { adminUsersEnabled, type AdminRole } from "./users";

function sha256Hex(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex");
}

export function sessionJtiHash(jti: string): string {
    return sha256Hex(`egy-admin-session:${jti}`);
}

function rateKeyHash(scope: string, key: string): string {
    const salt = process.env.ADMIN_SESSION_SECRET ?? "egy-basketball-rate-limit";
    return sha256Hex(`${salt}|${scope}|${key}`);
}

// ---------------------------------------------------------------------------
// In-memory fallback (no DATABASE_URL): same semantics, one process only.
// ---------------------------------------------------------------------------

type MemorySession = { actor: string; absoluteExpiresAt: number; revoked: boolean };
type MemoryStores = {
    sessions: Map<string, MemorySession>;
    rate: Map<string, { count: number; windowStart: number }>;
};
// globalThis singleton: Next bundles the proxy and the route handlers
// separately, so a module-level Map would give each bundle its own
// registry (login registers in one, the proxy checks another).
const globalStores = globalThis as typeof globalThis & {
    __egyAdminMemoryStores?: MemoryStores;
};
globalStores.__egyAdminMemoryStores ??= { sessions: new Map(), rate: new Map() };
const memorySessions = globalStores.__egyAdminMemoryStores.sessions;
const memoryRate = globalStores.__egyAdminMemoryStores.rate;

/** Test hook: clears the in-memory fallback stores. */
export function resetMemoryAuthStoresForTests(): void {
    memorySessions.clear();
    memoryRate.clear();
}

function pruneMemory(now: number): void {
    for (const [hash, session] of memorySessions) {
        if (session.absoluteExpiresAt <= now) memorySessions.delete(hash);
    }
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export type RegisterSessionInput = {
    jti: string;
    actor: string;
    role: "owner" | "editor" | "viewer";
    expiresAt: number;
    absoluteExpiresAt: number;
};

/**
 * Registers an issued session so it can be revoked. Throws when a
 * database is configured but unreachable / unmigrated: the login route
 * must refuse rather than hand out an unrevocable token.
 */
export async function registerAdminSession(input: RegisterSessionInput): Promise<void> {
    const jtiHash = sessionJtiHash(input.jti);
    if (!hasDatabaseUrl()) {
        pruneMemory(Date.now());
        memorySessions.set(jtiHash, {
            actor: input.actor,
            absoluteExpiresAt: input.absoluteExpiresAt,
            revoked: false,
        });
        return;
    }
    const db = getDb();
    await db.execute(sql`
        INSERT INTO admin_sessions (jti_hash, actor_label, role, expires_at, absolute_expires_at)
        VALUES (${jtiHash}, ${input.actor}, ${input.role},
                ${new Date(input.expiresAt).toISOString()},
                ${new Date(input.absoluteExpiresAt).toISOString()})
        ON CONFLICT (jti_hash) DO UPDATE
            SET expires_at = EXCLUDED.expires_at,
                absolute_expires_at = EXCLUDED.absolute_expires_at,
                revoked_at = NULL
    `);
    // Opportunistic cleanup of long-dead rows (cheap, indexed).
    await db
        .execute(
            sql`DELETE FROM admin_sessions WHERE absolute_expires_at < now() - interval '7 days'`,
        )
        .catch(() => undefined);
}

export type SessionCheck = "active" | "revoked" | "unknown" | "unavailable";

/** Is this jti still a live, unrevoked session? */
export async function checkAdminSession(jti: string): Promise<SessionCheck> {
    const jtiHash = sessionJtiHash(jti);
    if (!hasDatabaseUrl()) {
        const session = memorySessions.get(jtiHash);
        if (!session) return "unknown";
        return session.revoked ? "revoked" : "active";
    }
    try {
        const result = (await getDb().execute(sql`
            SELECT revoked_at FROM admin_sessions WHERE jti_hash = ${jtiHash} LIMIT 1
        `)) as unknown as { rows: { revoked_at: string | Date | null }[] };
        const row = result.rows[0];
        if (!row) return "unknown";
        return row.revoked_at ? "revoked" : "active";
    } catch {
        return "unavailable";
    }
}

/** Revokes one session (logout). Throws on DB failure so callers know. */
export async function revokeAdminSession(jti: string): Promise<void> {
    const jtiHash = sessionJtiHash(jti);
    if (!hasDatabaseUrl()) {
        const session = memorySessions.get(jtiHash);
        if (session) session.revoked = true;
        else
            memorySessions.set(jtiHash, {
                actor: "shared-admin",
                absoluteExpiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
                revoked: true,
            });
        return;
    }
    await getDb().execute(sql`
        UPDATE admin_sessions SET revoked_at = now() WHERE jti_hash = ${jtiHash}
    `);
}

/** Revokes every live session (e.g. after a suspected leak). */
export async function revokeAllAdminSessions(): Promise<void> {
    if (!hasDatabaseUrl()) {
        for (const session of memorySessions.values()) session.revoked = true;
        return;
    }
    await getDb().execute(sql`
        UPDATE admin_sessions SET revoked_at = now() WHERE revoked_at IS NULL
    `);
}

/**
 * Full authorization: signature + password binding (auth.ts) AND the
 * server-side registry. A token whose jti was never registered (or was
 * revoked) is refused when a database is configured; in no-database
 * mode a token issued by another process is "unknown" and also refused
 * once this process has any registry state — login always registers,
 * so legitimate sessions are known to the issuing process.
 */
export async function authorizeAdminRequestFull(
    cookieHeader: string | null,
    now: number = Date.now(),
): Promise<AdminAuthorization> {
    const verdict = authorizeAdminRequest(cookieHeader, process.env, now);
    if (!verdict.ok) return verdict;
    const check = await checkAdminSession(verdict.jti);
    if (check === "active") {
        // Per-user session (Stage 4): the account must still exist, be
        // active, and its password hash must still match the token's
        // fingerprint — deactivation or a password reset kills the
        // session immediately. Role/actor are read fresh from the row
        // so a role change applies without re-login.
        if (verdict.authKind === "user" && verdict.uid) {
            if (!adminUsersEnabled() || !hasDatabaseUrl()) {
                return {
                    ok: false,
                    status: 401,
                    error: "انتهت الجلسة أو تم إلغاؤها. سجّل الدخول مرة أخرى.",
                };
            }
            const config = getAdminAuthConfig();
            if (!config.configured) {
                return { ok: false, status: 503, error: "داشبورد الإدارة مقفول حاليًا." };
            }
            const token = readCookie(cookieHeader, ADMIN_SESSION_COOKIE);
            const payload = readAdminSessionPayload(token, config.secret, now);
            try {
                const rows = await getDb()
                    .select({
                        id: adminUsers.id,
                        displayName: adminUsers.displayName,
                        email: adminUsers.email,
                        passwordHash: adminUsers.passwordHash,
                        role: adminUsers.role,
                        isActive: adminUsers.isActive,
                        deletedAt: adminUsers.deletedAt,
                    })
                    .from(adminUsers)
                    .where(eq(adminUsers.id, verdict.uid))
                    .limit(1);
                const user = rows[0];
                const expectedPv = user
                    ? adminPasswordFingerprint(user.passwordHash, config.secret)
                    : "";
                if (
                    !user ||
                    !user.isActive ||
                    user.deletedAt ||
                    !payload ||
                    payload.pv !== expectedPv
                ) {
                    return {
                        ok: false,
                        status: 401,
                        error: "انتهت الجلسة أو تم إلغاؤها. سجّل الدخول مرة أخرى.",
                    };
                }
                return {
                    ...verdict,
                    actor: user.displayName || user.email,
                    role: user.role as AdminRole,
                };
            } catch {
                return {
                    ok: false,
                    status: 503,
                    error: "تعذّر التحقق من حساب الإدارة في قاعدة البيانات. حاول مرة أخرى.",
                };
            }
        }
        return verdict;
    }
    if (check === "unavailable") {
        return {
            ok: false,
            status: 503,
            error:
                "تعذّر التحقق من الجلسة في قاعدة البيانات (غالبًا الهجرات الجديدة لسه ما اتطبقتش). " +
                "شغّل npm run db:migrate وبعدين حاول مرة أخرى.",
        };
    }
    return {
        ok: false,
        status: 401,
        error: "انتهت الجلسة أو تم إلغاؤها. سجّل الدخول مرة أخرى.",
    };
}

/** Actor label for audit rows, from the verified session cookie. */
export function adminActorFromCookie(cookieHeader: string | null): string {
    const config = getAdminAuthConfig();
    if (!config.configured) return "shared-admin";
    const token = readCookie(cookieHeader, ADMIN_SESSION_COOKIE);
    const payload = readAdminSessionPayload(token, config.secret, Date.now(), config.password);
    return payload?.actor ?? config.actor;
}

/**
 * Best-effort audit row for writes that are not already batched with
 * one (registrations review, content saves, uploads). The actor is
 * always recorded. Failure is logged by name only and never echoes
 * entity data; the write itself already succeeded, so this does not
 * throw into the response path.
 */
export async function writeAuditEntry(entry: {
    actor: string;
    /** admin_users.id when a named account acted (Stage 4). */
    actorId?: string | null;
    action: "create" | "update" | "delete" | "reset";
    collection: string;
    entityId: string | null;
    label: string;
}): Promise<void> {
    if (!hasDatabaseUrl()) return;
    try {
        await getDb()
            .insert(auditLog)
            .values({
                id: randomUUID(),
                actorId: entry.actorId ?? null,
                actorLabel: entry.actor.slice(0, 80),
                action: entry.action,
                collection: entry.collection.slice(0, 80),
                entityId: entry.entityId,
                label: entry.label.slice(0, 300),
            });
    } catch (error) {
        console.error(
            "audit log write failed",
            error instanceof Error ? error.name : "UnknownError",
        );
    }
}

// ---------------------------------------------------------------------------
// Shared atomic rate limit
// ---------------------------------------------------------------------------

export type RateLimitVerdict = { allowed: true } | { allowed: false; retryAfterMs: number };

/**
 * Atomically records one attempt and reports whether it is within the
 * budget. One upsert: concurrent instances cannot race past the limit
 * (the old check-then-record in memory could). Window resets are part
 * of the same statement. Returns "unavailable" when a configured
 * database cannot be reached — login then fails closed.
 */
export async function consumeRateLimit(
    scope: string,
    key: string,
    options: { maxAttempts: number; windowMs: number },
    now: number = Date.now(),
): Promise<RateLimitVerdict | "unavailable"> {
    const keyHash = rateKeyHash(scope, key);
    if (!hasDatabaseUrl()) {
        const mapKey = `${scope}:${keyHash}`;
        const entry = memoryRate.get(mapKey);
        if (!entry || now - entry.windowStart >= options.windowMs) {
            memoryRate.set(mapKey, { count: 1, windowStart: now });
            return { allowed: true };
        }
        entry.count += 1;
        if (entry.count <= options.maxAttempts) return { allowed: true };
        return { allowed: false, retryAfterMs: entry.windowStart + options.windowMs - now };
    }
    try {
        const windowSeconds = Math.ceil(options.windowMs / 1000);
        const result = (await getDb().execute(sql`
            INSERT INTO rate_limit_counters (scope, key_hash, count, window_start, updated_at)
            VALUES (${scope}, ${keyHash}, 1, now(), now())
            ON CONFLICT (scope, key_hash) DO UPDATE SET
                count = CASE
                    WHEN rate_limit_counters.window_start <= now() - make_interval(secs => ${windowSeconds})
                    THEN 1
                    ELSE rate_limit_counters.count + 1
                END,
                window_start = CASE
                    WHEN rate_limit_counters.window_start <= now() - make_interval(secs => ${windowSeconds})
                    THEN now()
                    ELSE rate_limit_counters.window_start
                END,
                updated_at = now()
            RETURNING count, window_start
        `)) as unknown as { rows: { count: number; window_start: string | Date }[] };
        const row = result.rows[0];
        if (!row) return "unavailable";
        if (row.count <= options.maxAttempts) return { allowed: true };
        const windowStart = new Date(row.window_start).getTime();
        return {
            allowed: false,
            retryAfterMs: Math.max(1000, windowStart + options.windowMs - Date.now()),
        };
    } catch {
        return "unavailable";
    }
}

/** Clears a counter after a successful login (best effort). */
export async function clearRateLimit(scope: string, key: string): Promise<void> {
    const keyHash = rateKeyHash(scope, key);
    if (!hasDatabaseUrl()) {
        memoryRate.delete(`${scope}:${keyHash}`);
        return;
    }
    await getDb()
        .execute(
            sql`DELETE FROM rate_limit_counters WHERE scope = ${scope} AND key_hash = ${keyHash}`,
        )
        .catch(() => undefined);
}
