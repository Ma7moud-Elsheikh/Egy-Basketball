// Registrations section logic for the dashboard: academy requests,
// opportunities and play/story registrations, mirroring the client's
// current registrations panel (three tabs) with our improvements:
// instant search, filters, statistics, duplicate and minor alerts.
//
// Storage: when DATABASE_URL is configured on the server, registrations
// live in Postgres and the dashboard reads/manages them through
// /api/admin/registrations (see src/lib/server/registrations.ts and
// docs/DATABASE_SETUP.md). Without it, the dashboard falls back —
// explicitly, with a banner — to this browser's localStorage state
// below. Seed data is invented demo data only — never real registrants,
// and it is never shown in database mode.
//
// Privacy rules (client brief): phone numbers and full names never
// appear publicly; minors need guardian consent; nothing is published
// before review. `publicDisplayName` is the only name form allowed out.

export type AcademyStatus = "new" | "contacted" | "rejected";

/** Optimistic-lock version from the database row (absent in local demo). */
export type Versioned = { version?: number };
export type Gender = "male" | "female";

export type AcademyRequest = Versioned & {
    id: string;
    name: string;
    age: number;
    area: string;
    group: string;
    phone: string;
    status: AcademyStatus;
    schedule: string;
    kind: string;
    level: string;
    language: string;
    email: string;
    /** Empty when the source record did not state it (database rows). */
    gender: Gender | "";
    requestedAt: string;
    notes: string;
    guardianConsent?: boolean;
    /** True when it came from the public form on this device. */
    fromPublicForm?: boolean;
};

export type OpportunityPost = Versioned & {
    id: string;
    title: string;
    kind: string;
    governorate: string;
    contactName: string;
    phone: string;
    email: string;
    description: string;
    status: "pending" | "approved" | "rejected";
    submittedAt: string;
};

export type PlayRegistration = Versioned & {
    id: string;
    date: string;
    place: string;
    name: string;
    phone: string;
    ageCategory: string;
    /** Structured age in years; the publish guard reads this first. */
    ageYears?: number | null;
    level: string;
    note: string;
    noteHidden: boolean;
    published: boolean;
    hasPhoto: boolean;
    heightCm?: number;
    weightKg?: number;
    places: string[];
    /** Missing profile fields on legacy records (client panel warning). */
    missingFields: string[];
    guardianConsent?: boolean;
};

export type PendingPlayerEdit = {
    id: string;
    playerId: string;
    playerName: string;
    field: string;
    oldValue: string;
    newValue: string;
    submittedAt: string;
};

export type PlayerEditLogEntry = {
    id: string;
    playerId: string;
    playerName: string;
    description: string;
    at: string;
    /** Snapshot to restore on undo. */
    undoSnapshot?: PlayRegistration;
};

export type WeeklyAttendance = {
    id: string;
    place: string;
    day: string;
    date: string;
    coming: number;
    notComing: number;
};

export type GeneralStatus = "new" | "pending" | "contacted" | "approved" | "rejected";

export type GeneralRegistration = Versioned & {
    id: string;
    date: string;
    name: string;
    kind: string;
    governorate: string;
    contact: string;
    email: string;
    bio: string;
    status?: GeneralStatus;
};

export type RegistrationsState = {
    academy: AcademyRequest[];
    opportunities: OpportunityPost[];
    play: PlayRegistration[];
    pendingEdits: PendingPlayerEdit[];
    editLog: PlayerEditLogEntry[];
    attendance: WeeklyAttendance[];
    general: GeneralRegistration[];
};

export const REGISTRATIONS_STORAGE_KEY = "egy-basketball-admin-registrations-v1";
/** Legacy key public forms once saved submissions to; purged on load. */
export const PUBLIC_SUBMISSIONS_KEY = "egy-basketball-registrations";

// ---------------------------------------------------------------------------
// Invented demo seed — clearly demo, no real people.
// ---------------------------------------------------------------------------

export function demoRegistrationsState(): RegistrationsState {
    return {
        academy: [
            {
                id: "demo-ac-1",
                name: "لاعب تجريبي أول",
                age: 14,
                area: "مدينة نصر",
                group: "ناشئين",
                phone: "01000000001",
                status: "new",
                schedule: "الجمعة 6 مساءً",
                kind: "تدريب خاص",
                level: "مبتدئ",
                language: "عربي",
                email: "demo1@example.com",
                gender: "male",
                requestedAt: "2026-12-20",
                notes: "بيانات تجريبية للعرض",
                guardianConsent: true,
            },
            {
                id: "demo-ac-2",
                name: "لاعبة تجريبية ثانية",
                age: 19,
                area: "المعادي",
                group: "سيدات",
                phone: "01000000002",
                status: "contacted",
                schedule: "السبت 4 عصرًا",
                kind: "مجموعة صغيرة",
                level: "متوسط",
                language: "عربي",
                email: "demo2@example.com",
                gender: "female",
                requestedAt: "2026-12-19",
                notes: "",
            },
            {
                id: "demo-ac-3",
                name: "لاعب تجريبي أول",
                age: 14,
                area: "مدينة نصر",
                group: "ناشئين",
                phone: "01000000003",
                status: "new",
                schedule: "الجمعة 6 مساءً",
                kind: "تدريب خاص",
                level: "مبتدئ",
                language: "عربي",
                email: "demo3@example.com",
                gender: "male",
                requestedAt: "2026-12-21",
                notes: "طلب مكرر تجريبي",
                guardianConsent: false,
            },
            {
                id: "demo-ac-4",
                name: "لاعب تجريبي رابع",
                age: 27,
                area: "طنطا",
                group: "رجال",
                phone: "01000000004",
                status: "new",
                schedule: "الخميس 8 مساءً",
                kind: "مجموعة صغيرة",
                level: "متقدم",
                language: "إنجليزي",
                email: "demo4@example.com",
                gender: "male",
                requestedAt: "2026-12-18",
                notes: "",
            },
        ],
        opportunities: [
            {
                id: "demo-op-1",
                title: "اختبار ناشئين تجريبي",
                kind: "اختبار أداء",
                governorate: "القاهرة",
                contactName: "جهة تجريبية",
                phone: "01000000005",
                email: "demo5@example.com",
                description: "فرصة تجريبية للعرض فقط",
                status: "pending",
                submittedAt: "2026-12-20",
            },
        ],
        play: [
            {
                id: "demo-pl-1",
                date: "2026-12-20",
                place: "مركز شباب تجريبي",
                name: "لاعب تجريبي خامس",
                phone: "01000000006",
                ageCategory: "تحت 16",
                level: "متوسط",
                note: "ملاحظة تجريبية",
                noteHidden: false,
                published: true,
                hasPhoto: false,
                heightCm: 178,
                weightKg: 70,
                places: ["مدينة نصر"],
                missingFields: [],
                guardianConsent: true,
            },
            {
                id: "demo-pl-2",
                date: "2026-11-02",
                place: "مركز شباب تجريبي",
                name: "لاعب تجريبي سادس",
                phone: "01000000007",
                ageCategory: "رجال",
                level: "مبتدئ",
                note: "",
                noteHidden: false,
                published: false,
                hasPhoto: false,
                places: [],
                missingFields: ["الطول", "الوزن", "الأماكن"],
            },
        ],
        pendingEdits: [
            {
                id: "demo-pe-1",
                playerId: "demo-pl-1",
                playerName: "لاعب تجريبي خامس",
                field: "المستوى",
                oldValue: "متوسط",
                newValue: "متقدم",
                submittedAt: "2026-12-21",
            },
        ],
        editLog: [],
        attendance: [
            {
                id: "demo-at-1",
                place: "مركز شباب تجريبي أ",
                day: "الجمعة",
                date: "2026-12-25",
                coming: 0,
                notComing: 0,
            },
            {
                id: "demo-at-2",
                place: "مركز شباب تجريبي ب",
                day: "الخميس",
                date: "2026-12-24",
                coming: 0,
                notComing: 0,
            },
        ],
        general: [
            {
                id: "demo-ge-1",
                date: "2026-12-20",
                name: "مسجل تجريبي",
                kind: "مدرب",
                governorate: "الغربية",
                contact: "01000000008",
                email: "demo8@example.com",
                bio: "نبذة تجريبية للعرض",
                status: "pending",
            },
        ],
    };
}

// ---------------------------------------------------------------------------
// Pure logic (tested): filters, duplicates, minors, stats, CSV, privacy.
// ---------------------------------------------------------------------------

export type AcademyFilters = {
    query?: string;
    area?: string;
    level?: string;
    gender?: Gender | "";
    ageBand?: string;
    status?: AcademyStatus | "";
};

export function ageBand(age: number): string {
    if (age < 13) return "تحت 13";
    if (age < 18) return "13-17";
    if (age < 25) return "18-24";
    return "25+";
}

export const AGE_BANDS = ["تحت 13", "13-17", "18-24", "25+"] as const;

export function isMinor(age: number): boolean {
    return age > 0 && age < 18;
}

/** Minor without recorded guardian consent needs attention before anything. */
export function minorNeedsConsent(r: { age?: number; guardianConsent?: boolean }): boolean {
    return typeof r.age === "number" && isMinor(r.age) && r.guardianConsent !== true;
}

/**
 * May a play registration be marked published? Stage 3 (2026-12-31):
 * the decision reads the STRUCTURED age (ageYears) first. Only legacy
 * rows without it fall back to parsing the free-text category — with
 * Arabic-Indic digits normalized and every common spelling covered
 * («تحت ١٦», «U16», «16-18», «ناشئين», «براعم»…). A category that
 * cannot be proven adult FAILS CLOSED: without recorded guardian
 * consent it is not publishable until an admin records the exact age
 * or the consent. The old narrow regex let «١٦ سنة» and «ناشئين»
 * straight through as adults.
 */
const ADULT_CATEGORY = /(رجال|سيدات|كبار|عمومي|فوق\s*18|18\s*\+|\+18|senior|adult|men|women)/i;
const MINOR_CATEGORY = /(ناشئ|براعم|أشبال|اشبال|صغار|شباب تحت|تحت\s*السن|قاصر|junior|youth|kids)/i;

export function playAgeState(r: {
    ageYears?: number | null;
    ageCategory?: string;
}): "minor" | "adult" | "unknown" {
    if (typeof r.ageYears === "number" && Number.isFinite(r.ageYears) && r.ageYears > 0) {
        return r.ageYears < 18 ? "minor" : "adult";
    }
    const category = (r.ageCategory ?? "")
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .trim();
    if (!category) return "unknown";
    const under = category.match(/تحت\s*(\d{1,2})/) ?? category.match(/\bu\s*-?\s*(\d{1,2})\b/i);
    if (under) return Number(under[1]) <= 18 ? "minor" : "adult";
    const range = category.match(/(\d{1,2})\s*[-–/]\s*(\d{1,2})/);
    if (range) return Number(range[1]) < 18 ? "minor" : "adult";
    const exact = category.match(/^(\d{1,3})\s*(سنة|سنوات|عام|years?)?$/);
    if (exact) return Number(exact[1]) < 18 ? "minor" : "adult";
    if (MINOR_CATEGORY.test(category)) return "minor";
    if (ADULT_CATEGORY.test(category)) return "adult";
    return "unknown";
}

export function canPublishPlay(r: {
    ageYears?: number | null;
    ageCategory?: string;
    guardianConsent?: boolean;
}): boolean {
    if (r.guardianConsent === true) return true;
    return playAgeState(r) === "adult";
}

function normalize(text: string): string {
    return text.trim().toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه");
}

export function filterAcademy(requests: AcademyRequest[], f: AcademyFilters): AcademyRequest[] {
    const q = normalize(f.query ?? "");
    return requests.filter((r) => {
        if (f.area && r.area !== f.area) return false;
        if (f.level && r.level !== f.level) return false;
        if (f.gender && r.gender !== f.gender) return false;
        if (f.ageBand && ageBand(r.age) !== f.ageBand) return false;
        if (f.status && r.status !== f.status) return false;
        if (q) {
            const hay = normalize(`${r.name} ${r.area} ${r.phone} ${r.email} ${r.group}`);
            if (!hay.includes(q)) return false;
        }
        return true;
    });
}

/** Ids of requests whose normalized name appears more than once. */
export function duplicateNameIds(requests: AcademyRequest[]): Set<string> {
    const counts = new Map<string, number>();
    for (const r of requests)
        counts.set(normalize(r.name), (counts.get(normalize(r.name)) ?? 0) + 1);
    return new Set(
        requests.filter((r) => (counts.get(normalize(r.name)) ?? 0) > 1).map((r) => r.id),
    );
}

export function countBy<T>(
    items: T[],
    key: (item: T) => string,
): { label: string; count: number }[] {
    const map = new Map<string, number>();
    for (const item of items) map.set(key(item), (map.get(key(item)) ?? 0) + 1);
    return [...map.entries()]
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ar"));
}

export function newRequestsCount(requests: AcademyRequest[]): number {
    return requests.filter((r) => r.status === "new").length;
}

/**
 * The only name form allowed publicly: first name + last initial.
 * Full names and phone numbers must never be published.
 */
export function publicDisplayName(fullName: string): string {
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "";
    if (parts.length === 1) return parts[0];
    return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

/**
 * Batch 3 decision (2026-12-26), safest option: seed records stay (they
 * show how the section works) but every one is visibly badged
 * «بيانات تجريبية» and its phone/email are partially masked wherever
 * shown or exported, so demo data can never be mistaken for — or used
 * as — a real person's contact details. Records from the public form
 * (id `public-…`) are NOT masked: the admin needs them to make contact.
 * Seed ids are the `demo-…` ids from demoRegistrationsState() and they
 * survive in saved localStorage state, so the check works after reload.
 */
export function isDemoRecord(id: string): boolean {
    return id.startsWith("demo-");
}

/** 01000000001 -> 0100•••••01 ; short/empty values pass through masked-safe. */
export function maskPhone(phone: string): string {
    const digits = phone.replace(/\D/g, "");
    if (digits.length <= 6) return phone ? "••••••" : phone;
    return `${digits.slice(0, 4)}${"•".repeat(digits.length - 6)}${digits.slice(-2)}`;
}

/** demo1@example.com -> d•••@example.com */
export function maskEmail(email: string): string {
    const at = email.indexOf("@");
    if (at <= 0) return email ? "•••" : email;
    return `${email[0]}•••${email.slice(at)}`;
}

/** Display form: masked for demo seed records, untouched for real ones. */
export function displayPhone(record: { id: string; phone: string }): string {
    return isDemoRecord(record.id) ? maskPhone(record.phone) : record.phone;
}

export function displayEmail(record: { id: string; email: string }): string {
    return isDemoRecord(record.id) ? maskEmail(record.email) : record.email;
}

function csvCell(value: string | number | undefined): string {
    let text = String(value ?? "");
    // Formula injection: a cell starting with = + - @ (or tab/CR, or
    // whitespace before them) executes as a formula when the export is
    // opened in a spreadsheet. Prefixing a single quote forces text.
    // Registration names/notes are submitter-controlled, so this is a
    // real path, not a theoretical one.
    if (typeof value === "string" && /^[\s\t\r]*[=+\-@|%]/.test(text)) {
        text = `'${text}`;
    }
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function academyToCsv(requests: AcademyRequest[]): string {
    const header = [
        "الاسم",
        "السن",
        "المنطقة",
        "المجموعة",
        "الموبايل",
        "الحالة",
        "الجدول",
        "النوع",
        "المستوى",
        "اللغة",
        "الإيميل",
        "تاريخ الطلب",
        "ملاحظات",
    ];
    const rows = requests.map((r) =>
        [
            r.name,
            r.age,
            r.area,
            r.group,
            displayPhone(r),
            r.status,
            r.schedule,
            r.kind,
            r.level,
            r.language,
            displayEmail(r),
            r.requestedAt,
            r.notes,
        ]
            .map(csvCell)
            .join(","),
    );
    return "﻿" + [header.join(","), ...rows].join("\n");
}

export function playToCsv(play: PlayRegistration[]): string {
    const header = [
        "التاريخ",
        "المكان",
        "الاسم",
        "الموبايل",
        "الفئة العمرية",
        "المستوى",
        "منشور",
        "ملاحظة",
    ];
    const rows = play.map((p) =>
        [
            p.date,
            p.place,
            p.name,
            displayPhone(p),
            p.ageCategory,
            p.level,
            p.published ? "نعم" : "لا",
            p.noteHidden ? "" : p.note,
        ]
            .map(csvCell)
            .join(","),
    );
    return "﻿" + [header.join(","), ...rows].join("\n");
}

// ---------------------------------------------------------------------------
// Public-form submissions saved on this device → academy requests.
// ---------------------------------------------------------------------------

type PublicSubmission = {
    ref?: string;
    form?: string;
    values?: Record<string, string>;
    guardianConsent?: boolean;
    savedAt?: string;
};

export function academyFromPublicSubmissions(raw: unknown): AcademyRequest[] {
    if (!Array.isArray(raw)) return [];
    const out: AcademyRequest[] = [];
    for (const item of raw as PublicSubmission[]) {
        if (!item || item.form !== "academy" || !item.values) continue;
        const v = item.values;
        out.push({
            id: `public-${item.ref ?? out.length}`,
            name: v.name ?? "",
            age: Number(v.age) || 0,
            area: v.area ?? "",
            group: "",
            phone: v.whatsapp ?? "",
            status: "new",
            schedule: "",
            kind: "تدريب",
            level: v.level ?? "",
            language: "عربي",
            email: v.email ?? "",
            gender: v.gender === "بنت" ? "female" : "male",
            requestedAt: (item.savedAt ?? "").slice(0, 10),
            notes: v.notes ?? "",
            guardianConsent: item.guardianConsent,
            fromPublicForm: true,
        });
    }
    return out;
}

// ---------------------------------------------------------------------------
// localStorage persistence (server-safe), same pattern as repository.ts.
// ---------------------------------------------------------------------------

function storage(): Storage | null {
    try {
        return typeof window === "undefined" ? null : window.localStorage;
    } catch {
        return null;
    }
}

export function loadRegistrationsState(): RegistrationsState {
    const store = storage();
    if (!store) return demoRegistrationsState();
    try {
        const raw = store.getItem(REGISTRATIONS_STORAGE_KEY);
        const state = raw ? (JSON.parse(raw) as RegistrationsState) : demoRegistrationsState();
        // Registration data is never kept in browser storage anymore:
        // purge any legacy device-local submissions instead of merging
        // minors' names/phones into the dashboard from localStorage.
        store.removeItem(PUBLIC_SUBMISSIONS_KEY);
        return state;
    } catch {
        return demoRegistrationsState();
    }
}

export function saveRegistrationsState(state: RegistrationsState): void {
    try {
        storage()?.setItem(REGISTRATIONS_STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Storage unavailable (private mode): demo keeps working in memory.
    }
}
