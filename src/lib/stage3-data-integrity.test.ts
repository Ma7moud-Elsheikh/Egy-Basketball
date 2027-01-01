import { describe, expect, it } from "vitest";

import {
    academyToCsv,
    canPublishPlay,
    playAgeState,
    playToCsv,
    type AcademyRequest,
    type PlayRegistration,
} from "@/lib/admin/registrations";
import { validateSubmission, academyForm, returnToBasketForm } from "@/lib/forms";
import { containsContactDetails, sanitizePublicText } from "@/lib/sanitize-public";
import { validateAttendance, validateBanners } from "@/lib/server/content-validation";
import { inspectImage, sniffImageKind } from "@/lib/server/image-inspect";
import { isPurgeEligible, retentionCutoffs } from "@/lib/server/registration-retention";
import { parseRegistrationsPageParams, parseRegistrationDelete } from "@/lib/server/registrations";
import { validateStatsPage, validateStatsPages, type StatsPage } from "@/lib/stats-pages";
import { isUpcomingMatch } from "@/lib/data/matches";
import { getSafeExternalUrl } from "@/lib/url";

// Stage 3 data-integrity tests (2026-12-31): every fix in the stage
// gets a direct test here; db-repository service behaviour (optimistic
// lock, deleted parents, complete delete guard) is tested against the
// in-memory port in db-repository.test.ts additions below the service.

describe("structured minor age check (fail closed)", () => {
    it("reads the structured age first", () => {
        expect(playAgeState({ ageYears: 16, ageCategory: "رجال" })).toBe("minor");
        expect(playAgeState({ ageYears: 25, ageCategory: "تحت 16" })).toBe("adult");
        expect(canPublishPlay({ ageYears: 16, guardianConsent: false })).toBe(false);
        expect(canPublishPlay({ ageYears: 16, guardianConsent: true })).toBe(true);
    });

    it("catches Arabic spellings the old regex missed", () => {
        for (const category of [
            "١٦ سنة",
            "تحت ١٦",
            "U16",
            "u-18",
            "16-18",
            "ناشئين",
            "براعم",
            "أشبال",
        ]) {
            expect(
                canPublishPlay({ ageCategory: category, guardianConsent: false }),
                category,
            ).toBe(false);
        }
    });

    it("fails closed on unknown categories, allows proven adults", () => {
        expect(canPublishPlay({ ageCategory: "فئة خاصة", guardianConsent: false })).toBe(false);
        expect(canPublishPlay({ ageCategory: "", guardianConsent: false })).toBe(false);
        expect(canPublishPlay({ ageCategory: "رجال", guardianConsent: false })).toBe(true);
        expect(canPublishPlay({ ageCategory: "٢٥ سنة", guardianConsent: false })).toBe(true);
        expect(canPublishPlay({ ageCategory: "18+", guardianConsent: false })).toBe(true);
    });

    it("form validation reads Arabic-Indic age digits", () => {
        const errors = validateSubmission(
            returnToBasketForm,
            {
                name: "اسم",
                whatsapp: "01012345678",
                age: "١٦",
                gender: "ولد",
                level: "مبتدئ تمامًا",
                governorate: "الغربية",
            },
            { privacy: true, guardian: false },
        );
        expect(errors.guardian).toBeTruthy();
        expect(errors.age).toBeUndefined();
        const adult = validateSubmission(
            academyForm,
            {
                name: "اسم",
                whatsapp: "٠١٠١٢٣٤٥٦٧٨",
                age: "٢٥",
                gender: "ولد",
                level: "مبتدئ تمامًا",
                area: "مدينة نصر",
            },
            { privacy: true, guardian: false },
        );
        expect(adult).toEqual({});
    });
});

describe("CSV formula injection", () => {
    const academy = (name: string, notes: string): AcademyRequest => ({
        id: "a1",
        name,
        age: 20,
        area: "طنطا",
        group: "",
        phone: "01012345678",
        status: "new",
        schedule: "",
        kind: "تدريب",
        level: "",
        language: "",
        email: "",
        gender: "male",
        requestedAt: "2026-12-31",
        notes,
    });

    it("neutralizes formula-leading cells", () => {
        const csv = academyToCsv([
            academy("=2+5", "+SUM(A1:A9)"),
            academy("@cmd", "  -2+3"),
            academy("اسم عادي", "ملاحظة"),
        ]);
        expect(csv).toContain("'=2+5");
        expect(csv).toContain("'+SUM(A1:A9)");
        expect(csv).toContain("'@cmd");
        expect(csv).toContain("'  -2+3");
        expect(csv).toContain("اسم عادي");
        expect(csv).not.toContain("\n=2+5");
    });

    it("play export is sanitized too", () => {
        const play: PlayRegistration = {
            id: "p1",
            date: "2026-12-31",
            place: '=HYPERLINK("http://evil")',
            name: "اسم",
            phone: "01012345678",
            ageCategory: "رجال",
            level: "",
            note: "",
            noteHidden: false,
            published: false,
            hasPhoto: false,
            places: [],
            missingFields: [],
        };
        expect(playToCsv([play])).toContain("'=HYPERLINK");
    });
});

describe("public opportunity text sanitization", () => {
    it("strips Egyptian mobiles in written forms, emails and wa.me links", () => {
        const text =
            "للتقديم كلمنا 0101 234 5678 أو +20 111-234-5678 أو ٠١٢١٢٣٤٥٦٧٨ أو coach@example.com أو wa.me/201012345678 والحضور الجمعة";
        const clean = sanitizePublicText(text);
        expect(clean).not.toMatch(/0101|234 5678|example\.com|wa\.me|٠١٢/);
        expect(clean).toContain("والحضور الجمعة");
        expect(containsContactDetails(text)).toBe(true);
        expect(containsContactDetails("اختبارات تحت 16 سنة الجمعة 5 مساءً")).toBe(false);
    });
});

describe("content validation (attendance / banners / stats)", () => {
    it("attendance: bounds, types, duplicates", () => {
        expect(
            validateAttendance([
                { id: "a", place: "صالة", day: "الجمعة", date: "", coming: 5, notComing: 1 },
            ]).ok,
        ).toBe(true);
        expect(validateAttendance([{ id: "a", place: "", coming: 0, notComing: 0 }]).ok).toBe(
            false,
        );
        expect(validateAttendance([{ id: "a", place: "x", coming: -1, notComing: 0 }]).ok).toBe(
            false,
        );
        expect(validateAttendance([{ id: "a", place: "x", coming: 1.5, notComing: 0 }]).ok).toBe(
            false,
        );
        expect(
            validateAttendance([
                { id: "a", place: "x", coming: 0, notComing: 0 },
                { id: "a", place: "y", coming: 0, notComing: 0 },
            ]).ok,
        ).toBe(false);
        expect(validateAttendance("nope").ok).toBe(false);
        expect(
            validateAttendance(
                Array.from({ length: 201 }, (_, i) => ({
                    id: `a${i}`,
                    place: "x",
                    coming: 0,
                    notComing: 0,
                })),
            ).ok,
        ).toBe(false);
    });

    it("banners: safe URL type and limits only", () => {
        expect(validateBanners({ "zone:cairo": "https://example.com/a.png" }).ok).toBe(true);
        expect(validateBanners({ "zone:cairo": "/images/zones/cairo.webp" }).ok).toBe(true);
        expect(validateBanners({ "zone:cairo": "data:image/png;base64,AAAA" }).ok).toBe(false);
        expect(validateBanners({ "zone:cairo": "javascript:alert(1)" }).ok).toBe(false);
        expect(validateBanners({ "zone:cairo": "http://example.com/a.png" }).ok).toBe(false);
        expect(validateBanners({ "zone:cairo": "https://user:pass@example.com/a.png" }).ok).toBe(
            false,
        );
        expect(validateBanners({ "zone:cairo": `/images/${"a".repeat(3000)}` }).ok).toBe(false);
        expect(validateBanners({ "evil:key": "https://example.com/a.png" }).ok).toBe(false);
        expect(validateBanners({ "zone:cairo": "" })).toEqual({ ok: true, value: {} });
    });

    const page = (patch: Partial<StatsPage> = {}): StatsPage => ({
        id: "p1",
        slug: "u14-finals",
        title: "إحصائيات",
        competition: "",
        season: "",
        source: "",
        updatedAt: "",
        teams: [
            {
                id: "t1",
                name: "الأهلي",
                players: [
                    {
                        id: "pl1",
                        name: "لاعب",
                        jersey: "7",
                        played: 5,
                        minutes: "24:30",
                        points: 50,
                        rebounds: 20,
                        assists: 10,
                        steals: 3,
                        blocks: 1,
                        shooting: "20/40",
                        efficiency: 60,
                    },
                ],
            },
        ],
        ...patch,
    });

    it("stats: full structural validation", () => {
        expect(validateStatsPage(page())).toBeNull();
        const bad = (mutate: (p: StatsPage) => void) => {
            const p = page();
            mutate(p);
            return validateStatsPage(p);
        };
        expect(bad((p) => (p.teams[0].players[0].points = -1))).toBeTruthy();
        expect(bad((p) => (p.teams[0].players[0].points = 1.5))).toBeTruthy();
        expect(bad((p) => (p.teams[0].players[0].shooting = "41/40"))).toBeTruthy();
        expect(bad((p) => (p.teams[0].players[0].minutes = "abc"))).toBeTruthy();
        expect(bad((p) => (p.teams[0].players[0].efficiency = Number.NaN))).toBeTruthy();
        expect(bad((p) => (p.title = "x".repeat(301)))).toBeTruthy();
        expect(bad((p) => p.teams.push({ ...p.teams[0] }))).toBeTruthy();
        expect(validateStatsPages([page(), page({ id: "p2" })])).toBeTruthy(); // same slug
        expect(validateStatsPages("nope")).toBeTruthy();
        expect(validateStatsPages([page()])).toBeNull();
    });
});

describe("image inspection (magic bytes + EXIF strip)", () => {
    function jpegWithExif(): Uint8Array {
        const app1Payload = new TextEncoder().encode("Exif\0\0GPSDATA");
        const app1 = [0xff, 0xe1, 0x00, app1Payload.length + 2, ...app1Payload];
        // SOF0: precision 8, height 16, width 32, 1 component
        const sof = [0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x20, 0x01, 0x01, 0x11, 0x00];
        const sos = [
            0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xaa, 0xbb, 0xff, 0xd9,
        ];
        return new Uint8Array([0xff, 0xd8, ...app1, ...sof, ...sos]);
    }

    it("sniffs real kinds and rejects renamed files", () => {
        expect(sniffImageKind(jpegWithExif())).toBe("jpeg");
        expect(sniffImageKind(new TextEncoder().encode("<html>not an image</html>"))).toBeNull();
        const renamed = inspectImage(new TextEncoder().encode("MZ executable"), "image/png");
        expect(renamed.ok).toBe(false);
        const mismatch = inspectImage(jpegWithExif(), "image/png");
        expect(mismatch.ok).toBe(false);
    });

    it("strips JPEG EXIF/GPS and reads dimensions", () => {
        const result = inspectImage(jpegWithExif(), "image/jpeg");
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.image.width).toBe(32);
            expect(result.image.height).toBe(16);
            expect(new TextDecoder().decode(result.image.bytes)).not.toContain("GPSDATA");
            expect(new TextDecoder().decode(result.image.bytes)).not.toContain("Exif");
        }
    });

    it("strips PNG text/eXIf chunks", () => {
        const chunk = (type: string, data: number[]) => {
            const len = data.length;
            return [
                (len >> 24) & 255,
                (len >> 16) & 255,
                (len >> 8) & 255,
                len & 255,
                ...new TextEncoder().encode(type),
                ...data,
                0,
                0,
                0,
                0, // CRC (not verified by the stripper)
            ];
        };
        const ihdr = chunk("IHDR", [0, 0, 0, 16, 0, 0, 0, 8, 8, 2, 0, 0, 0]);
        const text = chunk("tEXt", [...new TextEncoder().encode("GPS\0secret")]);
        const iend = chunk("IEND", []);
        const png = new Uint8Array([
            0x89,
            0x50,
            0x4e,
            0x47,
            0x0d,
            0x0a,
            0x1a,
            0x0a,
            ...ihdr,
            ...text,
            ...iend,
        ]);
        const result = inspectImage(png, "image/png");
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.image.width).toBe(16);
            expect(new TextDecoder().decode(result.image.bytes)).not.toContain("secret");
        }
    });

    it("rejects decompression-bomb dimensions", () => {
        const sof = [0xff, 0xc0, 0x00, 0x0b, 0x08, 0x1f, 0x40, 0x1f, 0x40, 0x01, 0x01, 0x11, 0x00];
        const sos = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xff, 0xd9];
        const huge = new Uint8Array([0xff, 0xd8, ...sof, ...sos]);
        expect(inspectImage(huge, "image/jpeg").ok).toBe(false);
    });
});

describe("registrations pagination + retention", () => {
    it("parses and clamps page params", () => {
        expect(parseRegistrationsPageParams(new URLSearchParams())).toEqual({
            page: 1,
            pageSize: 50,
            collection: null,
        });
        expect(
            parseRegistrationsPageParams(
                new URLSearchParams("page=3&pageSize=5000&collection=play"),
            ),
        ).toEqual({ page: 3, pageSize: 100, collection: "play" });
        expect(
            parseRegistrationsPageParams(new URLSearchParams("page=-2&collection=clubs")),
        ).toEqual({ page: 1, pageSize: 50, collection: null });
    });

    it("delete parsing carries purge + version", () => {
        expect(
            parseRegistrationDelete({
                collection: "academy",
                id: "a1",
                expectedVersion: 4,
                purge: true,
            }),
        ).toMatchObject({ ok: true, purge: true, expectedVersion: 4 });
    });

    it("retention eligibility follows the documented policy", () => {
        const now = new Date("2026-12-31T00:00:00Z");
        const daysAgo = (days: number) => new Date(now.getTime() - days * 86400000);
        expect(isPurgeEligible({ deletedAt: daysAgo(91), updatedAt: daysAgo(91) }, now)).toBe(true);
        expect(isPurgeEligible({ deletedAt: daysAgo(89), updatedAt: daysAgo(89) }, now)).toBe(
            false,
        );
        expect(
            isPurgeEligible({ deletedAt: null, status: "rejected", updatedAt: daysAgo(181) }, now),
        ).toBe(true);
        expect(
            isPurgeEligible({ deletedAt: null, status: "approved", updatedAt: daysAgo(999) }, now),
        ).toBe(false);
        expect(retentionCutoffs(now).softDeletedBefore < now).toBe(true);
    });
});

describe("canonical upcoming + safe source URL", () => {
    const today = "2026-12-31";
    const now = new Date("2026-12-31T12:00:00+02:00");
    it("one definition: live/postponed/cancelled in, started-scheduled out", () => {
        const base = { startsAt: "2026-12-31T18:00:00+02:00", startsAtIsDateOnly: false };
        expect(isUpcomingMatch({ ...base, status: "live" }, today, now)).toBe(true);
        expect(isUpcomingMatch({ ...base, status: "postponed" }, today, now)).toBe(true);
        expect(isUpcomingMatch({ ...base, status: "cancelled" }, today, now)).toBe(true);
        expect(isUpcomingMatch({ ...base, status: "scheduled" }, today, now)).toBe(true);
        expect(
            isUpcomingMatch(
                {
                    status: "scheduled",
                    startsAt: "2026-12-31T10:00:00+02:00",
                    startsAtIsDateOnly: false,
                },
                today,
                now,
            ),
        ).toBe(false);
        expect(
            isUpcomingMatch(
                {
                    status: "finished",
                    startsAt: "2027-01-01T18:00:00+02:00",
                    startsAtIsDateOnly: false,
                },
                today,
                now,
            ),
        ).toBe(false);
    });

    it("sourceUrl href sanitization", () => {
        expect(getSafeExternalUrl("https://example.com/x")).toBe("https://example.com/x");
        expect(getSafeExternalUrl("javascript:alert(1)")).toBeNull();
        expect(getSafeExternalUrl("data:text/html,hi")).toBeNull();
        expect(getSafeExternalUrl(null)).toBeNull();
    });
});
