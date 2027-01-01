import { describe, expect, it } from "vitest";

import { createRateLimiter } from "./rate-limit";

// Stage 2 limits: poll votes and instant search get a per-process
// fixed-window ceiling (no Neon write per request — see rate-limit.ts
// for why login/registrations keep the shared atomic counter instead).
describe("createRateLimiter", () => {
    it("allows up to the budget, then blocks with a retry delay", () => {
        const limiter = createRateLimiter({ maxAttempts: 3, windowMs: 60_000 });
        const t0 = 1_000_000;
        expect(limiter.consume("1.2.3.4", t0)).toEqual({ allowed: true });
        expect(limiter.consume("1.2.3.4", t0 + 1000)).toEqual({ allowed: true });
        expect(limiter.consume("1.2.3.4", t0 + 2000)).toEqual({ allowed: true });
        const blocked = limiter.consume("1.2.3.4", t0 + 3000);
        expect(blocked.allowed).toBe(false);
        if (!blocked.allowed) expect(blocked.retryAfterMs).toBe(57_000);
    });

    it("tracks keys independently and resets after the window", () => {
        const limiter = createRateLimiter({ maxAttempts: 1, windowMs: 60_000 });
        const t0 = 1_000_000;
        expect(limiter.consume("1.2.3.4", t0).allowed).toBe(true);
        expect(limiter.consume("5.6.7.8", t0).allowed).toBe(true);
        expect(limiter.consume("1.2.3.4", t0 + 1000).allowed).toBe(false);
        expect(limiter.consume("1.2.3.4", t0 + 60_000).allowed).toBe(true);
    });

    it("bounds memory by evicting oldest windows, never clearing all", () => {
        const limiter = createRateLimiter({ maxAttempts: 1, windowMs: 60_000, maxKeys: 3 });
        const t0 = 1_000_000;
        limiter.consume("a", t0);
        limiter.consume("b", t0 + 1);
        limiter.consume("c", t0 + 2);
        limiter.consume("d", t0 + 3); // evicts "a" only
        expect(limiter.size()).toBe(3);
        // b/c/d keep their spent budget (no clear-all fresh start)…
        expect(limiter.consume("b", t0 + 4).allowed).toBe(false);
        // …while the evicted key starts over.
        expect(limiter.consume("a", t0 + 5).allowed).toBe(true);
    });

    it("prunes expired windows on insert", () => {
        const limiter = createRateLimiter({ maxAttempts: 5, windowMs: 1000 });
        limiter.consume("a", 0);
        limiter.consume("b", 500);
        limiter.consume("c", 2000);
        expect(limiter.size()).toBe(1);
    });
});
