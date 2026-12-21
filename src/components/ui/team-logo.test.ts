import { describe, expect, it } from "vitest";
import { teamHue, teamInitials } from "./team-logo";

describe("team initials badge", () => {
    it("uses first letters of meaningful words", () => {
        expect(teamInitials("الأهلي")).toBe("أ");
        expect(teamInitials("نادي الزمالك للألعاب الرياضية")).toBe("زل");
        expect(teamInitials("")).toBe("؟");
    });

    it("keeps a stable colour per name", () => {
        expect(teamHue("الأهلي")).toBe(teamHue("الأهلي"));
        expect(teamHue("الأهلي")).toBeGreaterThanOrEqual(0);
        expect(teamHue("الأهلي")).toBeLessThan(360);
    });
});
