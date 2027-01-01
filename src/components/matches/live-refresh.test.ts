import { describe, expect, it } from "vitest";

import { liveRefreshDelayMs } from "./live-refresh";

// Stage 2 limits: live-match polling is 60s ± jitter instead of a
// lockstep 15s per viewer.
describe("liveRefreshDelayMs", () => {
    it("stays within ±25% of the base interval", () => {
        expect(liveRefreshDelayMs(60, 0)).toBe(45_000);
        expect(liveRefreshDelayMs(60, 0.5)).toBe(60_000);
        expect(liveRefreshDelayMs(60, 1)).toBe(75_000);
    });
});
