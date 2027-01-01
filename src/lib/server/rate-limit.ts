// Lightweight per-process rate limit for public, high-frequency
// endpoints (fan-poll votes, instant search).
//
// Why in-memory and not the shared Postgres counter used for admin
// login / registrations (src/lib/admin/session-store.ts): those guard
// scarce, security-critical actions where a shared atomic counter is
// worth a Neon write per attempt. Poll/search are the opposite —
// high-frequency public traffic where a database write per request
// would burn the very Neon transfer/compute quota this limit exists
// to protect (search alone fires per keystroke burst). A per-instance
// fixed window costs nothing, stops naive floods from one client
// (the realistic abuse: a script hammering vote/search from one IP),
// and its imperfection is bounded: worst case a distributed flood
// gets `instances × limit`, while the CDN cache in front of both
// endpoints (s-maxage) and the one-vote-per-voter rule in the poll
// remain the real backstops. Login and registration submissions keep
// the shared atomic counter — do not downgrade those to this.
//
// The map is bounded: expired windows are pruned on insert and, at
// the cap, the oldest windows are evicted one by one (never a
// clear-all, which would hand every flooder a fresh budget).

export type RateLimitVerdict = { allowed: true } | { allowed: false; retryAfterMs: number };

export type RateLimiter = {
    consume: (key: string, now?: number) => RateLimitVerdict;
    /** Current tracked keys (tests / diagnostics). */
    size: () => number;
};

const DEFAULT_MAX_KEYS = 10_000;

export function createRateLimiter(options: {
    maxAttempts: number;
    windowMs: number;
    maxKeys?: number;
}): RateLimiter {
    const maxKeys = options.maxKeys ?? DEFAULT_MAX_KEYS;
    // Insertion-ordered: the first key is the oldest window.
    const windows = new Map<string, { count: number; windowStart: number }>();

    function prune(now: number): void {
        for (const [key, entry] of windows) {
            if (now - entry.windowStart >= options.windowMs) windows.delete(key);
            else break; // ordered by windowStart: the rest are fresher
        }
        while (windows.size >= maxKeys) {
            const oldest = windows.keys().next().value;
            if (oldest === undefined) break;
            windows.delete(oldest);
        }
    }

    return {
        consume(key, now = Date.now()) {
            const entry = windows.get(key);
            if (!entry || now - entry.windowStart >= options.windowMs) {
                if (!entry) prune(now);
                // Re-insert at the end so ordering stays by windowStart.
                windows.delete(key);
                windows.set(key, { count: 1, windowStart: now });
                return { allowed: true };
            }
            entry.count += 1;
            if (entry.count <= options.maxAttempts) return { allowed: true };
            return {
                allowed: false,
                retryAfterMs: Math.max(1000, entry.windowStart + options.windowMs - now),
            };
        },
        size: () => windows.size,
    };
}

// Budgets are generous for humans sharing one IP (cafe / club Wi-Fi
// NAT): a fan votes once per match; the search box debounces and the
// CDN caches each query for 5 minutes, so origin hits per person are
// a handful per minute. These only bite scripts.
export const pollVoteRateLimiter = createRateLimiter({ maxAttempts: 30, windowMs: 60_000 });
export const pollCountsRateLimiter = createRateLimiter({ maxAttempts: 120, windowMs: 60_000 });
export const searchRateLimiter = createRateLimiter({ maxAttempts: 120, windowMs: 60_000 });

/** 429 response shared by the limited public endpoints. */
export function rateLimitedResponse(retryAfterMs: number): Response {
    return Response.json(
        { error: "طلبات كتيرة في وقت قصير. استنى شوية وحاول مرة أخرى." },
        {
            status: 429,
            headers: {
                "Cache-Control": "no-store",
                "Retry-After": String(Math.ceil(retryAfterMs / 1000)),
            },
        },
    );
}
