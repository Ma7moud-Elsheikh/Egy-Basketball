import { describe, expect, it } from "vitest";
import {
    academyFromPublicSubmissions,
    academyToCsv,
    ageBand,
    countBy,
    demoRegistrationsState,
    duplicateNameIds,
    filterAcademy,
    minorNeedsConsent,
    newRequestsCount,
    publicDisplayName,
} from "./registrations";

const { academy } = demoRegistrationsState();

describe("academy filters", () => {
    it("filters by area, level, gender, age band and status", () => {
        expect(filterAcademy(academy, { area: "مدينة نصر" })).toHaveLength(2);
        expect(filterAcademy(academy, { gender: "female" })).toHaveLength(1);
        expect(filterAcademy(academy, { ageBand: "13-17" })).toHaveLength(2);
        expect(filterAcademy(academy, { status: "new" })).toHaveLength(3);
        expect(filterAcademy(academy, { level: "متقدم", gender: "male" })).toHaveLength(1);
    });

    it("searches instantly by name, area and phone", () => {
        expect(filterAcademy(academy, { query: "المعادي" })).toHaveLength(1);
        expect(filterAcademy(academy, { query: "01000000004" })).toHaveLength(1);
        expect(filterAcademy(academy, { query: "مش موجود" })).toHaveLength(0);
    });
});

describe("duplicates, minors and stats", () => {
    it("flags duplicate names", () => {
        const ids = duplicateNameIds(academy);
        expect(ids.has("demo-ac-1")).toBe(true);
        expect(ids.has("demo-ac-3")).toBe(true);
        expect(ids.has("demo-ac-2")).toBe(false);
    });

    it("flags minors without guardian consent only", () => {
        expect(minorNeedsConsent({ age: 14, guardianConsent: false })).toBe(true);
        expect(minorNeedsConsent({ age: 14, guardianConsent: true })).toBe(false);
        expect(minorNeedsConsent({ age: 27 })).toBe(false);
    });

    it("counts by area and new requests", () => {
        expect(countBy(academy, (r) => r.area)[0]).toEqual({ label: "مدينة نصر", count: 2 });
        expect(newRequestsCount(academy)).toBe(3);
        expect(ageBand(12)).toBe("تحت 13");
        expect(ageBand(30)).toBe("25+");
    });
});

describe("privacy and CSV", () => {
    it("never exposes the full name publicly", () => {
        expect(publicDisplayName("أحمد محمد علي")).toBe("أحمد ع.");
        expect(publicDisplayName("أحمد")).toBe("أحمد");
    });

    it("exports CSV with header and quoted cells", () => {
        const csv = academyToCsv([{ ...academy[0], notes: 'فيه "اقتباس", وفاصلة' }]);
        expect(csv).toContain("الاسم,السن,المنطقة");
        expect(csv).toContain('"فيه ""اقتباس"", وفاصلة"');
    });
});

describe("public form submissions", () => {
    it("maps only academy submissions from this device", () => {
        const mapped = academyFromPublicSubmissions([
            { ref: "A1", form: "academy", values: { name: "تجريبي", age: "15", area: "طنطا", whatsapp: "01000000009", level: "مبتدئ", gender: "ولد" }, guardianConsent: true, savedAt: "2026-12-21T10:00:00Z" },
            { ref: "B2", form: "directory", values: { name: "غيره" } },
            "junk",
        ]);
        expect(mapped).toHaveLength(1);
        expect(mapped[0]).toMatchObject({ id: "public-A1", age: 15, area: "طنطا", fromPublicForm: true });
    });
});
