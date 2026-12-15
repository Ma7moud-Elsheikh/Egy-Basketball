import { describe, expect, it } from "vitest";
import { buildHref, getSafeExternalUrl } from "./url";

describe("buildHref", () => {
    it("returns the bare path when there are no values", () => {
        expect(buildHref("/news", {})).toBe("/news");
    });

    it("skips empty values", () => {
        expect(
            buildHref("/matches", { tab: "results", team: "", venue: undefined, competition: null }),
        ).toBe("/matches?tab=results");
    });

    it("encodes special characters", () => {
        expect(buildHref("/search", { q: "a b&c" })).toBe("/search?q=a+b%26c");
    });

    it("accepts numbers", () => {
        expect(buildHref("/teams", { limit: 48 })).toBe("/teams?limit=48");
    });
});

describe("getSafeExternalUrl", () => {
    it("accepts web links", () => {
        expect(getSafeExternalUrl("https://example.com/news/1")).toBe("https://example.com/news/1");
        expect(getSafeExternalUrl("http://example.com")).toBe("http://example.com/");
    });

    it("rejects links that are not http or https", () => {
        expect(getSafeExternalUrl("javascript:alert(1)")).toBeNull();
        expect(getSafeExternalUrl("data:text/html,hello")).toBeNull();
        expect(getSafeExternalUrl("ftp://example.com/file")).toBeNull();
    });

    it("rejects text that is not a URL, and empty values", () => {
        expect(getSafeExternalUrl("not a url")).toBeNull();
        expect(getSafeExternalUrl("")).toBeNull();
        expect(getSafeExternalUrl(null)).toBeNull();
        expect(getSafeExternalUrl(undefined)).toBeNull();
    });
});
