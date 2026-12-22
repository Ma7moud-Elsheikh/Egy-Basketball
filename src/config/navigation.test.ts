import { describe, expect, it } from "vitest";
import { activeNavHref, mainNav } from "./navigation";

// Regression: on /contact the underline stayed on «المناطق» (/zones).
// A page outside the nav must light nothing, and exactly one item may win.

describe("activeNavHref", () => {
    it("lights nothing on pages outside the main nav", () => {
        expect(activeNavHref("/contact", mainNav)).toBeNull();
        expect(activeNavHref("/about", mainNav)).toBeNull();
        expect(activeNavHref("/privacy", mainNav)).toBeNull();
        expect(activeNavHref(null, mainNav)).toBeNull();
    });

    it("lights the matching section, including nested pages", () => {
        expect(activeNavHref("/", mainNav)).toBe("/");
        expect(activeNavHref("/zones", mainNav)).toBe("/zones");
        expect(activeNavHref("/clubs/club-c125", mainNav)).toBe("/clubs");
        expect(activeNavHref("/matches/", mainNav)).toBe("/matches");
    });

    it("never lets a parent section win over its child", () => {
        const items = [
            { label: "admin", href: "/admin" },
            { label: "competitions", href: "/admin/competitions" },
            { label: "clubs", href: "/admin/clubs" },
        ];
        expect(activeNavHref("/admin/competitions", items)).toBe("/admin/competitions");
        expect(activeNavHref("/admin/clubs", items)).toBe("/admin/clubs");
        expect(activeNavHref("/admin", items)).toBe("/admin");
    });
});
