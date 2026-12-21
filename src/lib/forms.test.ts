import { describe, expect, it } from "vitest";
import {
    academyForm,
    directoryForm,
    isEgyptianMobile,
    validateSubmission,
} from "./forms";

const validAcademy = {
    name: "أحمد محمد",
    whatsapp: "01012345678",
    age: "25",
    gender: "ولد",
    level: "مبتدئ تمامًا",
    area: "مدينة نصر",
};

describe("isEgyptianMobile", () => {
    it("accepts local and international formats", () => {
        expect(isEgyptianMobile("01012345678")).toBe(true);
        expect(isEgyptianMobile("+201112345678")).toBe(true);
        expect(isEgyptianMobile("00201512345678")).toBe(true);
    });

    it("rejects short or foreign numbers", () => {
        expect(isEgyptianMobile("010123")).toBe(false);
        expect(isEgyptianMobile("+447842783305")).toBe(false);
        expect(isEgyptianMobile("01312345678")).toBe(false);
    });
});

describe("validateSubmission", () => {
    it("accepts a complete adult submission with privacy consent", () => {
        expect(
            validateSubmission(academyForm, validAcademy, { privacy: true, guardian: false }),
        ).toEqual({});
    });

    it("requires guardian consent for minors", () => {
        const errors = validateSubmission(
            academyForm,
            { ...validAcademy, age: "14" },
            { privacy: true, guardian: false },
        );
        expect(errors.guardian).toBeTruthy();
        expect(
            validateSubmission(
                academyForm,
                { ...validAcademy, age: "14" },
                { privacy: true, guardian: true },
            ),
        ).toEqual({});
    });

    it("requires privacy consent and required fields in Arabic", () => {
        const errors = validateSubmission(academyForm, {}, { privacy: false, guardian: false });
        expect(errors.privacy).toBeTruthy();
        expect(errors.name).toContain("مطلوب");
        expect(errors.whatsapp).toBeTruthy();
    });

    it("validates optional email only when provided", () => {
        const base = {
            kind: "مدرب",
            name: "أحمد محمد",
            whatsapp: "01012345678",
            governorate: "القاهرة",
            bio: "خبرة عشر سنوات",
        };
        expect(
            validateSubmission(directoryForm, base, { privacy: true, guardian: false }),
        ).toEqual({});
        const errors = validateSubmission(
            directoryForm,
            { ...base, email: "not-an-email" },
            { privacy: true, guardian: false },
        );
        expect(errors.email).toBeTruthy();
    });
});
