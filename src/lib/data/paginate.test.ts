import { describe, expect, it } from "vitest";
import { paginate } from "./paginate";

const numbers = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

describe("paginate", () => {
    const items = numbers(25);

    it("returns the first page with a cursor for the next one", () => {
        const page = paginate(items, { limit: 10 });
        expect(page.items).toEqual(numbers(10));
        expect(page.nextCursor).toBe("10");
        expect(page.total).toBe(25);
    });

    it("returns the last page without a cursor", () => {
        const page = paginate(items, { limit: 10, cursor: "20" });
        expect(page.items).toEqual([21, 22, 23, 24, 25]);
        expect(page.nextCursor).toBeNull();
        expect(page.total).toBe(25);
    });

    it("uses a default limit of 20", () => {
        const page = paginate(items);
        expect(page.items).toHaveLength(20);
        expect(page.nextCursor).toBe("20");
    });

    it("caps the limit at 100", () => {
        expect(paginate(numbers(150), { limit: 500 }).items).toHaveLength(100);
    });

    it("always returns at least one item", () => {
        expect(paginate(items, { limit: 0 }).items).toHaveLength(1);
    });

    it("falls back to the default limit for a limit that is not a number", () => {
        expect(paginate(items, { limit: Number.NaN }).items).toHaveLength(20);
    });

    it("ignores an invalid or negative cursor", () => {
        expect(paginate(items, { limit: 3, cursor: "abc" }).items).toEqual([1, 2, 3]);
        expect(paginate(items, { limit: 3, cursor: "-5" }).items).toEqual([1, 2, 3]);
    });

    it("returns an empty page for an empty list", () => {
        expect(paginate([], { limit: 10 })).toEqual({ items: [], nextCursor: null, total: 0 });
    });
});
