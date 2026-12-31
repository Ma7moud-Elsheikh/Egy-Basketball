import { describe, expect, it } from "vitest";

import { PUBLIC_CONTENT_CACHE_LIFE, PUBLIC_CONTENT_RETRY_CACHE_LIFE } from "./content";
import { OPPORTUNITIES_CACHE_LIFE, OPPORTUNITIES_RETRY_CACHE_LIFE } from "./opportunities";

// Neon transfer guard: public reads revalidate daily (dashboard
// saves/approvals invalidate by tag with { expire: 0 }, so edits
// still appear immediately), and a failed read retries after at
// least 15 minutes instead of every 30 seconds.
describe("public content/opportunities cache lifetimes", () => {
    it.each([
        ["content", PUBLIC_CONTENT_CACHE_LIFE, PUBLIC_CONTENT_RETRY_CACHE_LIFE],
        ["opportunities", OPPORTUNITIES_CACHE_LIFE, OPPORTUNITIES_RETRY_CACHE_LIFE],
    ])("%s revalidates daily and retries failures after >= 15 minutes", (_name, success, retry) => {
        expect(success.revalidate).toBe(86_400);
        expect(success.expire).toBeGreaterThan(success.revalidate);
        expect(success.stale).toBe(300);
        expect(retry.revalidate).toBeGreaterThanOrEqual(900);
        expect(retry.expire).toBeGreaterThan(retry.revalidate);
        expect(retry.stale).toBe(300);
    });
});
