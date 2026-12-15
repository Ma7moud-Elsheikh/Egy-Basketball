import { describe, expect, it } from "vitest";
import { normalizeSearchText } from "./text";

describe("normalizeSearchText", () => {
    it("treats the alef variants as the same letter", () => {
        expect(normalizeSearchText("أحمد")).toBe("احمد");
        expect(normalizeSearchText("إسلام")).toBe("اسلام");
        expect(normalizeSearchText("آمال")).toBe("امال");
    });

    it("treats ta marbuta and ha as the same letter", () => {
        expect(normalizeSearchText("مدرسة")).toBe(normalizeSearchText("مدرسه"));
    });

    it("treats alef maqsura and ya as the same letter", () => {
        expect(normalizeSearchText("تجريبى")).toBe(normalizeSearchText("تجريبي"));
    });

    it("removes diacritics", () => {
        // Written with escapes so the marks cannot be lost by an editor:
        // meem + damma + hah + fatha + meem + shadda + fatha + dal
        const withMarks = "\u0645\u064F\u062D\u064E\u0645\u0651\u064E\u062F";
        expect(normalizeSearchText(withMarks)).toBe("محمد");
    });

    it("removes tatweel (letter elongation)", () => {
        expect(normalizeSearchText("\u0645\u062D\u0640\u0640\u0645\u062F")).toBe("محمد");
    });

    it("converts Arabic-Indic and Persian digits to Western digits", () => {
        expect(normalizeSearchText("فريق ٣")).toBe("فريق 3");
        expect(normalizeSearchText("فريق \u06F3")).toBe("فريق 3");
    });

    it("lowercases Latin letters and collapses whitespace", () => {
        expect(normalizeSearchText("  EGY   Basketball ")).toBe("egy basketball");
    });

    it("keeps different words different", () => {
        expect(normalizeSearchText("فريق 3")).not.toBe(normalizeSearchText("فريق 4"));
    });
});
