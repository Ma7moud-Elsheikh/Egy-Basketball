import { describe, expect, it } from "vitest";

import { adjustMatchStatusCounts, adjustNewsCategoryCounts, tabCount } from "./counts-sync";

const NOW = new Date("2027-01-01T12:00:00.000Z");
const upcoming = { status: "scheduled", startsAt: "2027-01-02T18:00:00.000Z" } as const;
const finished = { status: "finished", startsAt: "2026-12-30T18:00:00.000Z" } as const;

describe("adjustMatchStatusCounts", () => {
    it("a created upcoming match increments upcoming and total", () => {
        const next = adjustMatchStatusCounts(
            { live: 0, upcoming: 176, finished: 6900, awaitingResult: 93, total: 7169 },
            null,
            upcoming,
            NOW,
        );
        expect(next.upcoming).toBe(177);
        expect(next.total).toBe(7170);
        expect(next.finished).toBe(6900);
    });

    it("recording a result moves the match between buckets, total unchanged", () => {
        const next = adjustMatchStatusCounts(
            { live: 0, upcoming: 1, finished: 0, awaitingResult: 0, total: 1 },
            upcoming,
            finished,
            NOW,
        );
        expect(next).toEqual({ live: 0, upcoming: 0, finished: 1, awaitingResult: 0, total: 1 });
    });

    it("a delete decrements and never goes negative", () => {
        const next = adjustMatchStatusCounts(
            { live: 0, upcoming: 0, finished: 0, awaitingResult: 0, total: 0 },
            upcoming,
            null,
            NOW,
        );
        expect(next.upcoming).toBe(0);
        expect(next.total).toBe(0);
    });

    it("empty seed counts stay empty (local mode derives from dataset)", () => {
        expect(adjustMatchStatusCounts({}, null, upcoming, NOW)).toEqual({});
    });
});

describe("adjustNewsCategoryCounts", () => {
    it("create, move and delete adjust the right categories", () => {
        expect(adjustNewsCategoryCounts({ a: 2 }, null, "a")).toEqual({ a: 3 });
        expect(adjustNewsCategoryCounts({ a: 2, b: 1 }, "a", "b")).toEqual({ a: 1, b: 2 });
        expect(adjustNewsCategoryCounts({ a: 2 }, "a", null)).toEqual({ a: 1 });
        expect(adjustNewsCategoryCounts({ a: 2 }, "a", "a")).toEqual({ a: 2 });
    });
});

describe("tabCount (round 4)", () => {
    it("never lags rows already loaded in the tab", () => {
        expect(tabCount(2214, 2215)).toBe(2215);
    });
    it("keeps the server count when it is ahead", () => {
        expect(tabCount(2216, 2215)).toBe(2216);
    });
    it("falls back to loaded rows without a server count", () => {
        expect(tabCount(undefined, 42)).toBe(42);
    });
});
