import { describe, expect, it } from "vitest";
import {
    academyFromPublicSubmissions,
    academyToCsv,
    ageBand,
    countBy,
    demoRegistrationsState,
    displayEmail,
    displayPhone,
    duplicateNameIds,
    filterAcademy,
    isDemoRecord,
    maskEmail,
    maskPhone,
    playToCsv,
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

describe("demo seed marking and masking (batch 3)", () => {
    it("recognises only seed ids as demo", () => {
        expect(isDemoRecord("demo-ac-1")).toBe(true);
        expect(isDemoRecord("public-A1")).toBe(false);
    });

    it("masks phone and email partially", () => {
        expect(maskPhone("01000000001")).toBe("0100•••••01");
        expect(maskPhone("")).toBe("");
        expect(maskEmail("demo1@example.com")).toBe("d•••@example.com");
        expect(maskEmail("")).toBe("");
    });

    it("masks demo records but leaves real public-form records untouched", () => {
        const demo = academy[0];
        expect(displayPhone(demo)).toBe("0100•••••01");
        expect(displayEmail(demo)).toBe("d•••@example.com");
        const real = { ...demo, id: "public-A1" };
        expect(displayPhone(real)).toBe(demo.phone);
        expect(displayEmail(real)).toBe(demo.email);
    });

    it("exports masked contacts for demo rows in CSV", () => {
        const csv = academyToCsv([academy[0]]);
        expect(csv).toContain("0100•••••01");
        expect(csv).not.toContain("01000000001");
        expect(csv).not.toContain("demo1@example.com");
        const playCsv = playToCsv(demoRegistrationsState().play);
        expect(playCsv).not.toContain("01000000006");
    });
});
