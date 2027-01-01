import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Per-user admin accounts (Stage 4): real identities and roles on top
// of the admin_users table that existed unused since the schema was
// written. Disabled by default — nothing changes until the owner sets
// ADMIN_USERS_ENABLED=1 and creates accounts with
// `npm run admin:user` (see docs/ADMIN_USERS.md). No account or
// password is ever invented or seeded by code.
//
// Migration path from the shared password:
//   1. ADMIN_USERS_ENABLED=1  -> email+password login works alongside
//      the shared password (which stays "owner").
//   2. Create an owner account, verify login + audit actor.
//   3. ADMIN_SHARED_PASSWORD_DISABLED=1 -> shared password stops
//      working; only named accounts remain. Rollback = unset the flag.
//
// Roles: owner (everything), editor (content/entities/upload +
// registrations review, but NOT deleting registrations), viewer
// (read-only dashboard).

export type AdminRole = "owner" | "editor" | "viewer";

export const ADMIN_ROLES: readonly AdminRole[] = ["owner", "editor", "viewer"];

type EnvLike = Record<string, string | undefined>;

export function adminUsersEnabled(env: EnvLike = process.env): boolean {
    return env.ADMIN_USERS_ENABLED === "1";
}

export function sharedPasswordDisabled(env: EnvLike = process.env): boolean {
    return env.ADMIN_SHARED_PASSWORD_DISABLED === "1";
}

/** Minimum per-user password length (same bar as the shared password). */
export const MIN_USER_PASSWORD_LENGTH = 12;

// ---------------------------------------------------------------------------
// Password hashing: scrypt (node:crypto, no new dependency).
// Format: scrypt$N$r$p$saltB64$hashB64 — parameters travel with the
// hash so they can be raised later without invalidating old hashes.
// ---------------------------------------------------------------------------

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;

export function hashAdminPassword(password: string): string {
    const salt = randomBytes(16);
    const hash = scryptSync(password, salt, KEY_LENGTH, {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
    });
    return [
        "scrypt",
        SCRYPT_N,
        SCRYPT_R,
        SCRYPT_P,
        salt.toString("base64"),
        hash.toString("base64"),
    ].join("$");
}

export function verifyAdminUserPassword(password: string, stored: string): boolean {
    const parts = stored.split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const [, nRaw, rRaw, pRaw, saltB64, hashB64] = parts;
    const N = Number.parseInt(nRaw, 10);
    const r = Number.parseInt(rRaw, 10);
    const p = Number.parseInt(pRaw, 10);
    // Sanity bounds: a corrupted/hostile stored hash must not turn
    // verification into a memory/CPU denial of service.
    if (
        !Number.isInteger(N) || N < 1024 || N > 1_048_576 ||
        !Number.isInteger(r) || r < 1 || r > 32 ||
        !Number.isInteger(p) || p < 1 || p > 16
    ) {
        return false;
    }
    try {
        const expected = Buffer.from(hashB64, "base64");
        if (expected.length === 0 || expected.length > 256) return false;
        const actual = scryptSync(password, Buffer.from(saltB64, "base64"), expected.length, {
            N,
            r,
            p,
        });
        return timingSafeEqual(actual, expected);
    } catch {
        return false;
    }
}

// ---------------------------------------------------------------------------
// Role permissions
// ---------------------------------------------------------------------------

/**
 * May this role perform this dashboard API request? Enforced in the
 * proxy for every /api/admin/* mutation, and re-checked in the
 * registrations DELETE handler (defense in depth).
 */
export function roleCanPerform(role: AdminRole, method: string, pathname: string): boolean {
    if (method === "GET" || method === "HEAD") return true;
    if (pathname === "/api/admin/logout") return true;
    if (role === "owner") return true;
    if (role === "viewer") return false;
    // editor: everything except deleting registrations (personal data
    // destruction stays with the owner).
    if (method === "DELETE" && pathname === "/api/admin/registrations") return false;
    return true;
}

export const ADMIN_FORBIDDEN_MESSAGE =
    "حسابك الحالي لا يملك صلاحية تنفيذ هذا الإجراء. راجع مدير الداشبورد لو محتاج صلاحية أعلى.";

export function normalizeAdminEmail(value: string): string {
    return value.trim().toLowerCase().slice(0, 200);
}

export function isPlausibleAdminEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
