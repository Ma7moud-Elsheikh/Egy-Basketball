// Server-side registration logic (Part 3, 2026-12-28): validation and
// table mapping for the public registration forms, plus row mapping and
// patch validation for the dashboard API.
//
// SERVER ONLY: imported by src/app/api/registrations/route.ts and
// src/app/api/admin/registrations/route.ts. It never reads secrets
// itself; DATABASE_URL is consumed only by src/db/index.ts.
//
// PRIVACY (non-negotiable): contact details and minors' data are stored
// only in the registration tables, returned only by the authenticated
// dashboard API, and never published. Nothing here creates a public
// record: every submission lands as new/pending/unpublished, and a
// minor's submission without guardian consent is rejected outright by
// validateSubmission (same rule as the browser form).

import {
    academyRequests,
    generalRegistrations,
    opportunityPosts,
    playRegistrations,
} from "@/db/schema";
import {
    academyForm,
    directoryForm,
    normalizeFormDigits,
    opportunityForm,
    returnToBasketForm,
    validateSubmission,
    venueForm,
    type FormErrors,
    type FormValues,
    type RegistrationFormDef,
} from "@/lib/forms";
import type {
    AcademyRequest,
    GeneralRegistration,
    OpportunityPost,
    PlayRegistration,
} from "@/lib/admin/registrations";

export const REGISTRATION_FORMS: Record<string, RegistrationFormDef> = {
    [academyForm.id]: academyForm,
    [returnToBasketForm.id]: returnToBasketForm,
    [directoryForm.id]: directoryForm,
    [venueForm.id]: venueForm,
    [opportunityForm.id]: opportunityForm,
};

/** Hard cap for any single non-textarea field, on top of form rules. */
const MAX_FIELD_LENGTH = 300;

export type ParsedSubmission =
    | { ok: true; form: string; values: FormValues; guardian: boolean }
    | { ok: false; errors: FormErrors };

/**
 * Validates an untrusted public submission body. Unknown fields are
 * stripped, every value must be a string, select values must be one of
 * the form's own options (the browser check alone is not protection),
 * and the shared validateSubmission rules (required fields, Egyptian
 * mobile, age range, privacy + guardian consent) run again server-side.
 * A filled honeypot field rejects the submission as automated.
 */
export function parsePublicSubmission(body: unknown): ParsedSubmission {
    if (typeof body !== "object" || body === null) {
        return { ok: false, errors: { form: "طلب غير صالح." } };
    }
    const raw = body as Record<string, unknown>;
    if (typeof raw.website === "string" && raw.website.trim() !== "") {
        return { ok: false, errors: { form: "طلب غير صالح." } };
    }
    const def = typeof raw.form === "string" ? REGISTRATION_FORMS[raw.form] : undefined;
    if (!def) return { ok: false, errors: { form: "نوع الاستمارة غير معروف." } };
    if (typeof raw.values !== "object" || raw.values === null) {
        return { ok: false, errors: { form: "بيانات الاستمارة ناقصة." } };
    }

    const incoming = raw.values as Record<string, unknown>;
    const values: FormValues = {};
    const errors: FormErrors = {};
    for (const field of def.fields) {
        const value = incoming[field.id];
        if (value === undefined || value === null) continue;
        if (typeof value !== "string") {
            errors[field.id] = `«${field.label}» غير صالح.`;
            continue;
        }
        const trimmed = value.trim();
        if (field.type !== "textarea" && trimmed.length > MAX_FIELD_LENGTH) {
            errors[field.id] = `«${field.label}» طويل جدًا.`;
            continue;
        }
        if (field.type === "select" && trimmed !== "" && !(field.options ?? []).includes(trimmed)) {
            errors[field.id] = `اختر قيمة صحيحة في «${field.label}».`;
            continue;
        }
        values[field.id] = trimmed;
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const guardian = raw.guardian === true;
    const formErrors = validateSubmission(def, values, {
        privacy: raw.privacy === true,
        guardian,
    });
    if (Object.keys(formErrors).length > 0) return { ok: false, errors: formErrors };
    return { ok: true, form: def.id, values, guardian };
}

/** Today's date in Cairo as YYYY-MM-DD (registration day, not UTC day). */
export function cairoToday(now: Date = new Date()): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(now);
}

function lines(parts: (string | false | undefined)[]): string {
    return parts.filter((p): p is string => Boolean(p)).join("\n");
}

function labelled(label: string, value: string | undefined): string | false {
    return value?.trim() ? `${label}: ${value.trim()}` : false;
}

export type RegistrationInsert =
    | { table: "academy"; row: typeof academyRequests.$inferInsert }
    | { table: "opportunities"; row: typeof opportunityPosts.$inferInsert }
    | { table: "play"; row: typeof playRegistrations.$inferInsert }
    | { table: "general"; row: typeof generalRegistrations.$inferInsert };

/**
 * Maps one validated public submission onto its table. Fields the form
 * does not ask stay null/empty — nothing is invented. Extra form fields
 * with no column (preferred times, social links, venue details…) are
 * preserved as labelled lines inside the notes/bio/description column
 * so no submitted information is silently dropped. Governorate is kept
 * as the submitted label (governorateLabel); the FK id stays null
 * because the form submits names, not seeded governorate IDs.
 */
export function buildRegistrationInsert(
    form: string,
    values: FormValues,
    guardian: boolean,
    id: string,
    today: string,
): RegistrationInsert {
    const v = (key: string) => (values[key] ?? "").trim();
    const age = Number(normalizeFormDigits(v("age"))) || 0;
    const isMinor = age > 0 && age < 18;

    switch (form) {
        case "academy":
            return {
                table: "academy",
                row: {
                    id,
                    name: v("name"),
                    age,
                    area: v("area"),
                    // The public form does not ask for a group/schedule.
                    groupLabel: "",
                    phone: v("whatsapp"),
                    email: null,
                    gender: v("gender") === "بنت" ? "female" : "male",
                    status: "new",
                    kind: "تدريب",
                    level: v("level") || null,
                    language: null,
                    schedule: null,
                    notes: v("notes") || null,
                    guardianConsent: isMinor ? guardian : false,
                    fromPublicForm: true,
                    requestedAt: today,
                },
            };
        case "return-to-basket":
            return {
                table: "play",
                row: {
                    id,
                    registeredOn: today,
                    place: v("governorate"),
                    name: v("name"),
                    phone: v("whatsapp"),
                    // Exact age, so the dashboard minor/consent rules and
                    // canPublishPlay can read it back without guessing.
                    ageCategory: `${age} سنة`,
                    // Structured age: the publish guard reads this
                    // number, never the free-text category.
                    ageYears: age > 0 ? age : null,
                    level: v("level") || null,
                    note:
                        lines([
                            labelled("النوع", v("gender")),
                            labelled("الأيام والأوقات المفضلة", v("preferredTimes")),
                            labelled("ملاحظات", v("notes")),
                        ]) || null,
                    noteHidden: false,
                    // Never public before review; minors also need consent.
                    published: false,
                    guardianConsent: isMinor ? guardian : false,
                    hasPhoto: false,
                    places: v("governorate") ? [v("governorate")] : [],
                    missingFields: [],
                    status: "pending",
                },
            };
        case "directory":
            return {
                table: "general",
                row: {
                    id,
                    registeredOn: today,
                    name: v("name"),
                    kind: v("kind"),
                    governorateId: null,
                    governorateLabel: v("governorate") || null,
                    contact: v("whatsapp"),
                    email: v("email") || null,
                    bio:
                        lines([
                            labelled("المنطقة", v("area")),
                            labelled("النبذة", v("bio")),
                            labelled("روابط التواصل الاجتماعي", v("social")),
                        ]) || null,
                    status: "pending",
                },
            };
        case "venue":
            // Venue/academy self-registration shares the general table;
            // the first bio line keeps it distinguishable from directory
            // registrations of the same kind («أكاديمية»).
            return {
                table: "general",
                row: {
                    id,
                    registeredOn: today,
                    name: v("name"),
                    kind: v("kind"),
                    governorateId: null,
                    governorateLabel: v("governorate") || null,
                    contact: v("whatsapp"),
                    email: null,
                    bio:
                        lines([
                            "نوع الاستمارة: تسجيل ملعب/أكاديمية",
                            labelled("المنطقة / العنوان", v("area")),
                            labelled("المواعيد والأسعار والخدمات", v("details")),
                            labelled("وصف المكان", v("description")),
                        ]) || null,
                    status: "pending",
                },
            };
        case "opportunity":
            return {
                table: "opportunities",
                row: {
                    id,
                    title: `${v("kind")} — ${v("organization")}`,
                    kind: v("kind"),
                    governorateId: null,
                    governorateLabel: v("governorate") || null,
                    contactName: v("organization"),
                    phone: v("whatsapp"),
                    email: null,
                    description: lines([
                        labelled("الفئة العمرية", v("ageGroup")),
                        labelled("النوع", v("gender")),
                        labelled("الموعد", v("date")),
                        labelled("المكان", v("place")),
                        labelled("تفاصيل الفرصة", v("details")),
                    ]),
                    // Reviewed before anything is published; approving in
                    // the dashboard does not by itself put it on the
                    // public opportunities page (that page does not read
                    // this table yet — see docs/DATABASE_SETUP.md).
                    status: "pending",
                    submittedAt: today,
                },
            };
        default:
            throw new Error(`Unknown registration form: ${form}`);
    }
}

// ---------------------------------------------------------------------------
// Database rows -> dashboard shapes (contact data: admin API only)
// ---------------------------------------------------------------------------

// Only the columns the dashboard shapes read. Selecting these instead of
// select() keeps reviewed_by/reviewed_at and the audit timestamps off
// the wire (Neon transfer is metered; 2026-12-31 audit).
export const academyRowColumns = {
    id: academyRequests.id,
    name: academyRequests.name,
    age: academyRequests.age,
    area: academyRequests.area,
    groupLabel: academyRequests.groupLabel,
    phone: academyRequests.phone,
    status: academyRequests.status,
    schedule: academyRequests.schedule,
    kind: academyRequests.kind,
    level: academyRequests.level,
    language: academyRequests.language,
    email: academyRequests.email,
    gender: academyRequests.gender,
    requestedAt: academyRequests.requestedAt,
    notes: academyRequests.notes,
    guardianConsent: academyRequests.guardianConsent,
    fromPublicForm: academyRequests.fromPublicForm,
    version: academyRequests.version,
} as const;

export const opportunityRowColumns = {
    id: opportunityPosts.id,
    title: opportunityPosts.title,
    kind: opportunityPosts.kind,
    governorateLabel: opportunityPosts.governorateLabel,
    contactName: opportunityPosts.contactName,
    phone: opportunityPosts.phone,
    email: opportunityPosts.email,
    description: opportunityPosts.description,
    status: opportunityPosts.status,
    submittedAt: opportunityPosts.submittedAt,
    version: opportunityPosts.version,
} as const;

export const playRowColumns = {
    id: playRegistrations.id,
    registeredOn: playRegistrations.registeredOn,
    place: playRegistrations.place,
    name: playRegistrations.name,
    phone: playRegistrations.phone,
    ageCategory: playRegistrations.ageCategory,
    ageYears: playRegistrations.ageYears,
    level: playRegistrations.level,
    note: playRegistrations.note,
    noteHidden: playRegistrations.noteHidden,
    published: playRegistrations.published,
    hasPhoto: playRegistrations.hasPhoto,
    heightCm: playRegistrations.heightCm,
    weightKg: playRegistrations.weightKg,
    places: playRegistrations.places,
    missingFields: playRegistrations.missingFields,
    guardianConsent: playRegistrations.guardianConsent,
    version: playRegistrations.version,
} as const;

export const generalRowColumns = {
    id: generalRegistrations.id,
    registeredOn: generalRegistrations.registeredOn,
    name: generalRegistrations.name,
    kind: generalRegistrations.kind,
    governorateLabel: generalRegistrations.governorateLabel,
    contact: generalRegistrations.contact,
    email: generalRegistrations.email,
    bio: generalRegistrations.bio,
    status: generalRegistrations.status,
    version: generalRegistrations.version,
} as const;

type AcademyRow = Pick<typeof academyRequests.$inferSelect, keyof typeof academyRowColumns>;
type OpportunityRow = Pick<
    typeof opportunityPosts.$inferSelect,
    keyof typeof opportunityRowColumns
>;
type PlayRow = Pick<typeof playRegistrations.$inferSelect, keyof typeof playRowColumns>;
type GeneralRow = Pick<typeof generalRegistrations.$inferSelect, keyof typeof generalRowColumns>;

export function mapAcademyRow(row: AcademyRow): AcademyRequest {
    return {
        id: row.id,
        name: row.name,
        age: row.age,
        area: row.area,
        group: row.groupLabel,
        phone: row.phone,
        // The dashboard UI knows new/contacted/rejected; pending/approved
        // rows (not produced by the public form) display as new.
        status: row.status === "contacted" || row.status === "rejected" ? row.status : "new",
        schedule: row.schedule ?? "",
        kind: row.kind,
        level: row.level ?? "",
        language: row.language ?? "",
        email: row.email ?? "",
        gender: row.gender ?? "",
        requestedAt: row.requestedAt,
        notes: row.notes ?? "",
        guardianConsent: row.guardianConsent,
        fromPublicForm: row.fromPublicForm,
        version: row.version,
    };
}

export function mapOpportunityRow(row: OpportunityRow): OpportunityPost {
    return {
        id: row.id,
        title: row.title,
        kind: row.kind,
        governorate: row.governorateLabel ?? "",
        contactName: row.contactName,
        phone: row.phone,
        email: row.email ?? "",
        description: row.description,
        status: row.status === "approved" || row.status === "rejected" ? row.status : "pending",
        submittedAt: row.submittedAt,
        version: row.version,
    };
}

export function mapPlayRow(row: PlayRow): PlayRegistration {
    return {
        id: row.id,
        date: row.registeredOn,
        place: row.place,
        name: row.name,
        phone: row.phone,
        ageCategory: row.ageCategory,
        ageYears: row.ageYears,
        level: row.level ?? "",
        note: row.note ?? "",
        noteHidden: row.noteHidden,
        published: row.published,
        hasPhoto: row.hasPhoto,
        heightCm: row.heightCm ?? undefined,
        weightKg: row.weightKg ?? undefined,
        places: row.places ?? [],
        missingFields: row.missingFields ?? [],
        guardianConsent: row.guardianConsent,
        version: row.version,
    };
}

export function mapGeneralRow(row: GeneralRow): GeneralRegistration {
    return {
        id: row.id,
        date: row.registeredOn,
        name: row.name,
        kind: row.kind,
        governorate: row.governorateLabel ?? "",
        contact: row.contact,
        email: row.email ?? "",
        bio: row.bio ?? "",
        status: row.status,
        version: row.version,
    };
}

// ---------------------------------------------------------------------------
// Dashboard patch validation (allowlist per collection)
// ---------------------------------------------------------------------------

export type RegistrationCollection = "academy" | "opportunities" | "play" | "general";

export const REGISTRATION_COLLECTIONS: readonly RegistrationCollection[] = [
    "academy",
    "opportunities",
    "play",
    "general",
];

export type RegistrationPatch =
    | { collection: "academy"; set: { status: "new" | "contacted" | "rejected" } }
    | { collection: "opportunities"; set: { status: "pending" | "approved" | "rejected" } }
    | {
          collection: "play";
          set: {
              level?: string;
              noteHidden?: boolean;
              published?: boolean;
              ageYears?: number | null;
          };
      }
    | {
          collection: "general";
          set: { status: "pending" | "contacted" | "approved" | "rejected" };
      };

const STATUS_ALLOWLIST: Record<string, readonly string[]> = {
    academy: ["new", "contacted", "rejected"],
    opportunities: ["pending", "approved", "rejected"],
    general: ["pending", "contacted", "approved", "rejected"],
};

/**
 * Validates a dashboard PATCH body against a strict allowlist: only the
 * fields the dashboard manages, only the enum values the UI offers.
 * Contact fields, names, consent flags etc. can never be patched here.
 */
/** Optimistic-lock token: required on every dashboard mutation. */
export function parseExpectedVersion(
    raw: Record<string, unknown>,
): { ok: true; version: number } | { ok: false; error: string } {
    const value = raw.expectedVersion;
    if (typeof value === "number" && Number.isInteger(value) && value >= 1) {
        return { ok: true, version: value };
    }
    return {
        ok: false,
        error: "طلب التعديل ناقص رقم نسخة التسجيل، فاترفض حمايةً من الكتابة فوق تعديل أحدث. حدّث الصفحة وحاول تاني.",
    };
}

export function parseRegistrationPatch(
    body: unknown,
):
    | { ok: true; id: string; patch: RegistrationPatch; expectedVersion: number }
    | { ok: false; error: string } {
    if (typeof body !== "object" || body === null) {
        return { ok: false, error: "طلب غير صالح." };
    }
    const raw = body as Record<string, unknown>;
    const collection = raw.collection;
    const id = raw.id;
    if (
        typeof collection !== "string" ||
        !(REGISTRATION_COLLECTIONS as readonly string[]).includes(collection)
    ) {
        return { ok: false, error: "نوع التسجيل غير معروف." };
    }
    if (typeof id !== "string" || id === "" || id.length > 200) {
        return { ok: false, error: "معرّف التسجيل غير صالح." };
    }
    if (typeof raw.patch !== "object" || raw.patch === null) {
        return { ok: false, error: "بيانات التعديل ناقصة." };
    }
    const expected = parseExpectedVersion(raw);
    if (!expected.ok) return expected;
    const patch = raw.patch as Record<string, unknown>;
    const keys = Object.keys(patch);

    if (collection === "play") {
        const set: {
            level?: string;
            noteHidden?: boolean;
            published?: boolean;
            ageYears?: number | null;
        } = {};
        for (const key of keys) {
            if (key === "level" && typeof patch.level === "string" && patch.level.length <= 100) {
                set.level = patch.level;
            } else if (key === "noteHidden" && typeof patch.noteHidden === "boolean") {
                set.noteHidden = patch.noteHidden;
            } else if (key === "published" && typeof patch.published === "boolean") {
                set.published = patch.published;
            } else if (
                key === "ageYears" &&
                (patch.ageYears === null ||
                    (typeof patch.ageYears === "number" &&
                        Number.isInteger(patch.ageYears) &&
                        patch.ageYears >= 4 &&
                        patch.ageYears <= 90))
            ) {
                // Structured-age correction by the reviewer; this is
                // what unblocks a legacy minor record legitimately.
                set.ageYears = patch.ageYears as number | null;
            } else {
                return { ok: false, error: "تعديل غير مسموح على تسجيل اللعب." };
            }
        }
        if (keys.length === 0) return { ok: false, error: "مفيش تعديل مطلوب." };
        return { ok: true, id, patch: { collection, set }, expectedVersion: expected.version };
    }

    const allowed = STATUS_ALLOWLIST[collection];
    if (
        keys.length !== 1 ||
        keys[0] !== "status" ||
        typeof patch.status !== "string" ||
        !allowed.includes(patch.status)
    ) {
        return { ok: false, error: "حالة غير مسموحة لهذا النوع من التسجيلات." };
    }
    return {
        ok: true,
        id,
        patch: { collection, set: { status: patch.status } } as RegistrationPatch,
        expectedVersion: expected.version,
    };
}

export function parseRegistrationDelete(body: unknown):
    | {
          ok: true;
          collection: RegistrationCollection;
          id: string;
          expectedVersion: number;
          /** Hard erasure (deletion request), not the soft delete. */
          purge: boolean;
      }
    | { ok: false; error: string } {
    if (typeof body !== "object" || body === null) {
        return { ok: false, error: "طلب غير صالح." };
    }
    const raw = body as Record<string, unknown>;
    if (
        typeof raw.collection !== "string" ||
        !(REGISTRATION_COLLECTIONS as readonly string[]).includes(raw.collection)
    ) {
        return { ok: false, error: "نوع التسجيل غير معروف." };
    }
    if (typeof raw.id !== "string" || raw.id === "" || raw.id.length > 200) {
        return { ok: false, error: "معرّف التسجيل غير صالح." };
    }
    const expected = parseExpectedVersion(raw);
    if (!expected.ok) return expected;
    return {
        ok: true,
        collection: raw.collection as RegistrationCollection,
        id: raw.id,
        expectedVersion: expected.version,
        purge: raw.purge === true,
    };
}

// ---------------------------------------------------------------------------
// Real pagination (Stage 3): the old silent 500-row cap hid everything
// past it. Page size is bounded; totals are always returned so the
// dashboard can show exactly how much exists and load more.
// ---------------------------------------------------------------------------

export const REGISTRATIONS_DEFAULT_PAGE_SIZE = 50;
export const REGISTRATIONS_MAX_PAGE_SIZE = 100;

export interface RegistrationsPageParams {
    page: number;
    pageSize: number;
    collection: RegistrationCollection | null;
}

export function parseRegistrationsPageParams(
    searchParams: URLSearchParams,
): RegistrationsPageParams {
    const pageRaw = Number(searchParams.get("page"));
    const sizeRaw = Number(searchParams.get("pageSize"));
    const collectionRaw = searchParams.get("collection");
    return {
        page: Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1,
        pageSize:
            Number.isInteger(sizeRaw) && sizeRaw >= 1
                ? Math.min(sizeRaw, REGISTRATIONS_MAX_PAGE_SIZE)
                : REGISTRATIONS_DEFAULT_PAGE_SIZE,
        collection:
            collectionRaw && (REGISTRATION_COLLECTIONS as readonly string[]).includes(collectionRaw)
                ? (collectionRaw as RegistrationCollection)
                : null,
    };
}
