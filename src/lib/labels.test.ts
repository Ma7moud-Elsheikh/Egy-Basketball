import { describe, expect, it } from "vitest";
import { competitionFilterOptions } from "./labels";

// Near-duplicate competition filter options (2026-12-25 live review):
// spelling/punctuation variants collapse, real differences stay.
describe("competitionFilterOptions", () => {
    it("shows a spelling variant of the same competition once", () => {
        const options = competitionFilterOptions([
            { id: "a", name: "بطولة القاهرة ناشئين تحت 18 سنة", seasonLabel: "2026/2027" },
            { id: "b", name: "بطوله القاهره ناشئين تحت 18 سنه", seasonLabel: "2026/2027" },
            { id: "c", name: "بطولة القاهرة ناشئين تحت 16 سنة", seasonLabel: "2026/2027" },
        ]);
        expect(options.map((option) => option.value)).toEqual(["a", "c"]);
    });

    it("tells same-named records apart by season", () => {
        const options = competitionFilterOptions([
            { id: "a", name: "منطقة القاهرة شباب تحت 20 سنة", seasonLabel: "2025/2026" },
            { id: "b", name: "منطقة القاهرة شباب تحت 20 سنة", seasonLabel: "2026/2027" },
        ]);
        expect(options).toHaveLength(2);
        expect(options[0].label).toContain("2025/2026");
        expect(options[1].label).toContain("2026/2027");
    });
});
