import { afterEach, describe, expect, it, vi } from "vitest";

import { canPublishPlay } from "@/lib/admin/registrations";
import {
    buildRegistrationInsert,
    cairoToday,
    mapAcademyRow,
    mapPlayRow,
    parsePublicSubmission,
    parseRegistrationDelete,
    parseRegistrationPatch,
} from "./registrations";
import { POST as publicPost } from "@/app/api/registrations/route";
import {
    DELETE as adminDelete,
    GET as adminGet,
    PATCH as adminPatch,
} from "@/app/api/admin/registrations/route";

const validAcademy = {
    form: "academy",
    values: {
        name: "لاعب اختبار",
        whatsapp: "01012345678",
        age: "25",
        gender: "ولد",
        level: "مبتدئ تمامًا",
        area: "مدينة نصر",
    },
    privacy: true,
    guardian: false,
};

describe("parsePublicSubmission", () => {
    it("accepts a valid adult academy submission and strips unknown fields", () => {
        const parsed = parsePublicSubmission({
            ...validAcademy,
            values: { ...validAcademy.values, injected: "x", phone: "999" },
        });
        expect(parsed.ok).toBe(true);
        if (parsed.ok) {
            expect(parsed.values).not.toHaveProperty("injected");
            expect(parsed.values).not.toHaveProperty("phone");
        }
    });

    it("rejects a minor without guardian consent (server-side, not just UI)", () => {
        const parsed = parsePublicSubmission({
            ...validAcademy,
            values: { ...validAcademy.values, age: "14" },
            guardian: false,
        });
        expect(parsed.ok).toBe(false);
        if (!parsed.ok) expect(parsed.errors.guardian).toBeTruthy();
    });

    it("accepts a minor with guardian consent", () => {
        const parsed = parsePublicSubmission({
            ...validAcademy,
            values: { ...validAcademy.values, age: "14" },
            guardian: true,
        });
        expect(parsed.ok).toBe(true);
    });

    it("rejects select values outside the form options and bad phones", () => {
        const badSelect = parsePublicSubmission({
            ...validAcademy,
            values: { ...validAcademy.values, area: "مكان مخترع" },
        });
        expect(badSelect.ok).toBe(false);
        const badPhone = parsePublicSubmission({
            ...validAcademy,
            values: { ...validAcademy.values, whatsapp: "123" },
        });
        expect(badPhone.ok).toBe(false);
    });

    it("rejects unknown forms, missing privacy consent and honeypot fills", () => {
        expect(parsePublicSubmission({ form: "nope", values: {}, privacy: true }).ok).toBe(false);
        expect(parsePublicSubmission({ ...validAcademy, privacy: false }).ok).toBe(false);
        expect(parsePublicSubmission({ ...validAcademy, website: "http://spam" }).ok).toBe(false);
        expect(parsePublicSubmission(null).ok).toBe(false);
        expect(
            parsePublicSubmission({
                ...validAcademy,
                values: { ...validAcademy.values, name: 42 },
            }).ok,
        ).toBe(false);
    });
});

describe("buildRegistrationInsert", () => {
    const today = "2026-12-28";

    it("maps academy to academy_requests, unpublished and new", () => {
        const insert = buildRegistrationInsert(
            "academy",
            { ...validAcademy.values, age: "14", gender: "بنت", notes: "ملاحظة" },
            true,
            "academy-test",
            today,
        );
        expect(insert.table).toBe("academy");
        if (insert.table === "academy") {
            expect(insert.row).toMatchObject({
                status: "new",
                gender: "female",
                guardianConsent: true,
                fromPublicForm: true,
                requestedAt: today,
                phone: "01012345678",
            });
        }
    });

    it("maps return-to-basket to play_registrations, never published", () => {
        const insert = buildRegistrationInsert(
            "return-to-basket",
            {
                name: "لاعب اختبار",
                whatsapp: "01012345678",
                age: "16",
                gender: "ولد",
                level: "مبتدئ تمامًا",
                governorate: "الغربية",
                preferredTimes: "الجمعة مساءً",
            },
            true,
            "play-test",
            today,
        );
        expect(insert.table).toBe("play");
        if (insert.table === "play") {
            expect(insert.row).toMatchObject({
                published: false,
                guardianConsent: true,
                ageCategory: "16 سنة",
                place: "الغربية",
                status: "pending",
            });
            expect(insert.row.note).toContain("الجمعة مساءً");
        }
    });

    it("maps directory and venue to general_registrations keeping all fields", () => {
        const directory = buildRegistrationInsert(
            "directory",
            {
                kind: "مدرب",
                name: "مدرب اختبار",
                whatsapp: "01012345678",
                governorate: "القاهرة",
                area: "مدينة نصر",
                bio: "خبرة",
                social: "https://example.com/page",
            },
            false,
            "directory-test",
            today,
        );
        expect(directory.table).toBe("general");
        if (directory.table === "general") {
            expect(directory.row.governorateLabel).toBe("القاهرة");
            expect(directory.row.governorateId).toBeNull();
            expect(directory.row.bio).toContain("https://example.com/page");
            expect(directory.row.status).toBe("pending");
        }

        const venue = buildRegistrationInsert(
            "venue",
            {
                name: "ملعب اختبار",
                kind: "ملعب",
                governorate: "الجيزة",
                area: "الدقي",
                whatsapp: "01012345678",
                details: "يوميًا",
            },
            false,
            "venue-test",
            today,
        );
        expect(venue.table).toBe("general");
        if (venue.table === "general") {
            expect(venue.row.bio).toContain("تسجيل ملعب/أكاديمية");
            expect(venue.row.bio).toContain("يوميًا");
        }
    });

    it("maps opportunity to opportunity_posts as pending review", () => {
        const insert = buildRegistrationInsert(
            "opportunity",
            {
                organization: "نادي اختبار",
                kind: "اختبارات",
                ageGroup: "تحت 16 سنة",
                gender: "رجال",
                governorate: "القاهرة",
                date: "الجمعة",
                place: "الصالة",
                whatsapp: "01012345678",
                details: "الحضور بالبطاقة",
            },
            false,
            "opportunity-test",
            today,
        );
        expect(insert.table).toBe("opportunities");
        if (insert.table === "opportunities") {
            expect(insert.row.status).toBe("pending");
            expect(insert.row.title).toContain("نادي اختبار");
            expect(insert.row.description).toContain("تحت 16 سنة");
            expect(insert.row.description).toContain("الحضور بالبطاقة");
        }
    });
});

describe("row mapping + publish guard", () => {
    it("maps nullable database fields to dashboard shapes", () => {
        const academy = mapAcademyRow({
            id: "a1",
            name: "اسم",
            age: 20,
            area: "طنطا",
            groupLabel: "",
            phone: "01012345678",
            email: null,
            gender: null,
            status: "pending",
            kind: "تدريب",
            level: null,
            language: null,
            schedule: null,
            notes: null,
            guardianConsent: false,
            fromPublicForm: true,
            requestedAt: "2026-12-28",
            version: 3,
        });
        expect(academy).toMatchObject({ status: "new", gender: "", email: "" });

        const play = mapPlayRow({
            id: "p1",
            registeredOn: "2026-12-28",
            place: "الغربية",
            name: "اسم",
            phone: "01012345678",
            ageCategory: "16 سنة",
            ageYears: 16,
            level: null,
            note: null,
            noteHidden: false,
            published: false,
            guardianConsent: true,
            hasPhoto: false,
            heightCm: null,
            weightKg: null,
            places: ["الغربية"],
            missingFields: [],
            version: 2,
        });
        expect(play).toMatchObject({ level: "", heightCm: undefined, guardianConsent: true });
    });

    it("blocks publishing a known minor without guardian consent", () => {
        expect(canPublishPlay({ ageCategory: "16 سنة", guardianConsent: false })).toBe(false);
        expect(canPublishPlay({ ageCategory: "تحت 16", guardianConsent: false })).toBe(false);
        expect(canPublishPlay({ ageCategory: "16 سنة", guardianConsent: true })).toBe(true);
        expect(canPublishPlay({ ageCategory: "25 سنة", guardianConsent: false })).toBe(true);
        expect(canPublishPlay({ ageCategory: "رجال", guardianConsent: false })).toBe(true);
    });
});

describe("dashboard patch/delete validation", () => {
    it("allows only allowlisted status changes", () => {
        expect(
            parseRegistrationPatch({
                collection: "academy",
                id: "a1",
                patch: { status: "contacted" },
                expectedVersion: 1,
            }).ok,
        ).toBe(true);
        // No version token = stale/foreign client, refused.
        expect(
            parseRegistrationPatch({
                collection: "academy",
                id: "a1",
                patch: { status: "contacted" },
            }).ok,
        ).toBe(false);
        expect(
            parseRegistrationPatch({
                collection: "academy",
                id: "a1",
                patch: { status: "approved" },
                expectedVersion: 1,
            }).ok,
        ).toBe(false);
        expect(
            parseRegistrationPatch({
                collection: "academy",
                id: "a1",
                patch: { phone: "01000000000" },
                expectedVersion: 1,
            }).ok,
        ).toBe(false);
        expect(
            parseRegistrationPatch({
                collection: "play",
                id: "p1",
                patch: { published: true, guardianConsent: true },
                expectedVersion: 1,
            }).ok,
        ).toBe(false);
        expect(
            parseRegistrationPatch({
                collection: "play",
                id: "p1",
                patch: { published: true },
                expectedVersion: 1,
            }).ok,
        ).toBe(true);
    });

    it("validates delete bodies", () => {
        expect(
            parseRegistrationDelete({ collection: "play", id: "p1", expectedVersion: 2 }).ok,
        ).toBe(true);
        expect(parseRegistrationDelete({ collection: "play", id: "p1" }).ok).toBe(false);
        expect(
            parseRegistrationDelete({ collection: "clubs", id: "c1", expectedVersion: 1 }).ok,
        ).toBe(false);
        expect(parseRegistrationDelete({ collection: "play", id: "", expectedVersion: 1 }).ok).toBe(
            false,
        );
    });
});

describe("cairoToday", () => {
    it("returns a YYYY-MM-DD date", () => {
        expect(cairoToday(new Date("2026-12-28T12:00:00Z"))).toBe("2026-12-28");
    });
});

// Route-level checks without a database: the public endpoint must say
// so explicitly (503 + code) instead of pretending to store, and the
// admin endpoint must stay locked without a session.
describe("routes without DATABASE_URL / session", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    function publicRequest(body: unknown, ip: string) {
        return new Request("http://localhost/api/registrations", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                host: "localhost",
                origin: "http://localhost",
                "x-forwarded-for": ip,
            },
            body: JSON.stringify(body),
        });
    }

    it("public POST answers 503 database_not_configured, storing nothing", async () => {
        vi.stubEnv("DATABASE_URL", "");
        const response = await publicPost(publicRequest(validAcademy, "203.0.113.1"));
        expect(response.status).toBe(503);
        const data = await response.json();
        expect(data.code).toBe("database_not_configured");
        expect(JSON.stringify(data)).not.toContain("01012345678");
    });

    it("public POST rejects invalid submissions before any storage", async () => {
        vi.stubEnv("DATABASE_URL", "");
        const response = await publicPost(
            publicRequest({ ...validAcademy, privacy: false }, "203.0.113.2"),
        );
        expect(response.status).toBe(400);
    });

    it("public POST rejects cross-origin requests", async () => {
        const request = new Request("http://localhost/api/registrations", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                host: "localhost",
                origin: "http://evil.example",
                "x-forwarded-for": "203.0.113.3",
            },
            body: JSON.stringify(validAcademy),
        });
        expect((await publicPost(request)).status).toBe(403);
    });

    it("admin GET/PATCH/DELETE stay locked without a session", async () => {
        vi.stubEnv("ADMIN_PASSWORD", "");
        vi.stubEnv("ADMIN_SESSION_SECRET", "");
        const get = await adminGet(new Request("http://localhost/api/admin/registrations"));
        expect(get.status).toBe(503);
        const patch = await adminPatch(
            new Request("http://localhost/api/admin/registrations", {
                method: "PATCH",
                headers: { "content-type": "application/json", host: "localhost" },
                body: JSON.stringify({
                    collection: "academy",
                    id: "a1",
                    patch: { status: "contacted" },
                }),
            }),
        );
        expect(patch.status).toBe(503);
        const del = await adminDelete(
            new Request("http://localhost/api/admin/registrations", {
                method: "DELETE",
                headers: { "content-type": "application/json", host: "localhost" },
                body: JSON.stringify({ collection: "play", id: "p1" }),
            }),
        );
        expect(del.status).toBe(503);
    });
});
