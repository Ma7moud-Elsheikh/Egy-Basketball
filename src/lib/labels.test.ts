import { describe, expect, it } from "vitest";
import { competitionFilterOptions } from "./labels";

// Competition filter options. Phase 4: de-duplication is by identity
// (id/gender/age/governorate), never by name alone — a dashboard
// competition sharing a name with an imported one must stay selectable,
// with labels told apart.
describe("competitionFilterOptions", () => {
    it("keeps spelling variants as separate, distinguishable options", () => {
        const options = competitionFilterOptions([
            { id: "a", name: "بطولة القاهرة ناشئين تحت 18 سنة", seasonLabel: "2026/2027" },
            { id: "b", name: "بطوله القاهره ناشئين تحت 18 سنه", seasonLabel: "2026/2027" },
            { id: "c", name: "بطولة القاهرة ناشئين تحت 16 سنة", seasonLabel: "2026/2027" },
        ]);
        expect(options.map((option) => option.value)).toEqual(["a", "b", "c"]);
        expect(new Set(options.map((option) => option.label)).size).toBe(3);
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
