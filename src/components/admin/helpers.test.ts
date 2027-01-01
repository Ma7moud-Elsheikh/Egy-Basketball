import { describe, expect, it } from "vitest";
import {
    deriveSlug,
    exactOptionMatch,
    isPendingSelection,
    newMatchId,
    slugify,
} from "./helpers";

// Phase 2 (input integrity) pure-logic tests: picker pending state,
// exact-match auto-pick, slug derivation without the silent timestamp
// fallback, and readable new-match ids.

const clubs = [
    { value: "club-1", label: "الزمالك" },
    { value: "club-2", label: "الأهلي" },
    { value: "club-3", label: "مدينة نصر" },
];

describe("isPendingSelection", () => {
    it("is not pending before typing (query null)", () => {
        expect(isPendingSelection(null, "الزمالك")).toBe(false);
        expect(isPendingSelection(null, undefined)).toBe(false);
    });

    it("is not pending when typed text equals the selection, Arabic-normalized", () => {
        expect(isPendingSelection("الزمالك", "الزمالك")).toBe(false);
        expect(isPendingSelection("الاهلي", "الأهلي")).toBe(false);
        expect(isPendingSelection("مدينه نصر", "مدينة نصر")).toBe(false);
        expect(isPendingSelection("  الزمالك  ", "الزمالك")).toBe(false);
    });

    it("is pending for typed-but-unpicked text (the club-less team bug)", () => {
        expect(isPendingSelection("الزمال", undefined)).toBe(true);
        expect(isPendingSelection("نادي جديد", undefined)).toBe(true);
        expect(isPendingSelection("الأهلي", "الزمالك")).toBe(true);
    });

    it("clearing the text is pending only while a value is selected", () => {
        expect(isPendingSelection("", "الزمالك")).toBe(true);
        expect(isPendingSelection("", undefined)).toBe(false);
    });
});

describe("exactOptionMatch", () => {
    it("auto-picks a unique exact match after Arabic normalization", () => {
        expect(exactOptionMatch(clubs, "الاهلي")?.value).toBe("club-2");
        expect(exactOptionMatch(clubs, "مدينه نصر")?.value).toBe("club-3");
    });

    it("never auto-picks a partial or unknown name", () => {
        expect(exactOptionMatch(clubs, "الزمال")).toBeNull();
        expect(exactOptionMatch(clubs, "الإسماعيلي")).toBeNull();
        expect(exactOptionMatch(clubs, "")).toBeNull();
    });

    it("never auto-picks when two options share the normalized label", () => {
        const dupes = [
            { value: "a", label: "الزمالك" },
            { value: "b", label: "الزمالك" },
        ];
        expect(exactOptionMatch(dupes, "الزمالك")).toBeNull();
    });

    it("typing the explicit empty label selects the empty choice", () => {
        const match = exactOptionMatch(clubs, "بدون نادٍ", "بدون نادٍ (فريق أجنبي أو مستقل)");
        expect(match).toBeNull(); // not the full label: no guess
        expect(
            exactOptionMatch(clubs, "بدون نادٍ (فريق أجنبي أو مستقل)", "بدون نادٍ (فريق أجنبي أو مستقل)")
                ?.value,
        ).toBe("");
    });
});

describe("slugify / deriveSlug", () => {
    it("slugifies Latin names to kebab-case", () => {
        expect(slugify("Premier Men 2026")).toBe("premier-men-2026");
        expect(slugify("Zamalek--Squad 1")).toBe("zamalek-squad-1");
        expect(slugify("Café Team")).toBe("cafe-team");
    });

    it("Arabic-only names yield an empty slug, never a timestamp fallback", () => {
        expect(slugify("الزمالك")).toBe("");
        expect(slugify("الدوري الممتاز رجال")).toBe("");
        expect(deriveSlug("الزمالك", null)).toBe("");
        expect(deriveSlug("الزمالك", "")).toBe("");
    });

    it("derives from the English name when present", () => {
        expect(deriveSlug("الزمالك", "Zamalek SC")).toBe("zamalek-sc");
        expect(deriveSlug("Premier Men", "الدوري")).toBe("premier-men");
    });
});

describe("newMatchId", () => {
    it("builds match-YYYYMMDD-<home>-vs-<away>-<6 random>", () => {
        const id = newMatchId({
            startsAt: "2026-12-01T18:00:00.000Z",
            homeSlug: "zamalek--squad-1",
            awaySlug: "ahly",
            random: () => "x7k2p9",
        });
        expect(id).toBe("match-20261201-zamalek-squad-1-vs-ahly-x7k2p9");
    });

    it("uses the Cairo match day, not the UTC day", () => {
        // 22:30 UTC = 00:30 next day in Cairo (UTC+2 in winter).
        const id = newMatchId({
            startsAt: "2026-12-01T22:30:00.000Z",
            homeSlug: "ahly",
            awaySlug: "zamalek",
            random: () => "abc123",
        });
        expect(id.startsWith("match-20261202-")).toBe(true);
    });

    it("falls back to home/away for empty slugs and pads the tail", () => {
        const id = newMatchId({
            startsAt: "2026-12-01T18:00:00.000Z",
            homeSlug: "",
            awaySlug: "الزمالك",
            random: () => "ab",
        });
        expect(id).toBe("match-20261201-home-vs-away-ab0000");
    });

    it("default randomness produces a 6-char lowercase tail", () => {
        const id = newMatchId({
            startsAt: "2026-12-01T18:00:00.000Z",
            homeSlug: "ahly",
            awaySlug: "zamalek",
        });
        expect(id).toMatch(/^match-20261201-ahly-vs-zamalek-[a-z0-9]{6}$/);
    });
});
