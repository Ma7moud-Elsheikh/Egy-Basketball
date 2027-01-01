// Registration form definitions mirrored from the client's site services:
// academy training, return-to-basket, directory self-registration,
// venue/academy registration and posting an opportunity.
//
// Privacy rules (client brief): submitted data is never published as-is;
// phone numbers and full names never appear publicly; minors need guardian
// consent; every submission is reviewed before anything is published.
//
// Submissions POST to /api/registrations and land in Postgres when
// DATABASE_URL is configured; without it they fall back explicitly to
// the visitor's own browser (see registration-form.tsx and
// docs/DATABASE_SETUP.md). Definitions and validation here are shared
// by the browser form and the server endpoint.

import { serviceBannerKey } from "@/lib/banner-slots";

export type FormFieldType =
    "text" | "tel" | "email" | "number" | "select" | "textarea" | "checkboxes";

export type FormField = {
    id: string;
    label: string;
    type: FormFieldType;
    required?: boolean;
    placeholder?: string;
    options?: readonly string[];
    autoComplete?: string;
    dir?: "ltr" | "rtl";
    hint?: string;
};

export type RegistrationFormDef = {
    id: string;
    title: string;
    description: string;
    submitLabel: string;
    /**
     * Banner-override slot for this form's page header, from the
     * shared registry (lib/banner-slots.ts). Explicit because a form
     * title need not equal its service title (the academy form is
     * «احجز تقييمك المجاني», its service slot «أكاديمية العودة للسلة»).
     */
    bannerKey: string;
    /** Ask for age and require guardian consent under 18. */
    asksAge?: boolean;
    fields: readonly FormField[];
};

export const governorates27: readonly string[] = [
    "القاهرة",
    "الجيزة",
    "الإسكندرية",
    "الدقهلية",
    "البحر الأحمر",
    "البحيرة",
    "الفيوم",
    "الغربية",
    "الإسماعيلية",
    "المنوفية",
    "المنيا",
    "القليوبية",
    "الوادي الجديد",
    "السويس",
    "أسوان",
    "أسيوط",
    "بني سويف",
    "بورسعيد",
    "دمياط",
    "الشرقية",
    "جنوب سيناء",
    "كفر الشيخ",
    "مطروح",
    "الأقصر",
    "قنا",
    "شمال سيناء",
    "سوهاج",
];

const nameField: FormField = {
    id: "name",
    label: "الاسم بالكامل",
    type: "text",
    required: true,
    placeholder: "مثال: أحمد محمد",
    autoComplete: "name",
};

const whatsappField: FormField = {
    id: "whatsapp",
    label: "رقم الموبايل (واتساب)",
    type: "tel",
    required: true,
    placeholder: "01xxxxxxxxx",
    autoComplete: "tel",
    dir: "ltr",
    hint: "لن يظهر رقمك علنًا أبدًا؛ يُستخدم للتواصل معك فقط.",
};

const ageField: FormField = {
    id: "age",
    label: "السن",
    type: "number",
    required: true,
    placeholder: "مثال: 12",
};

const genderField: FormField = {
    id: "gender",
    label: "النوع",
    type: "select",
    required: true,
    options: ["ولد", "بنت"],
};

const levelField: FormField = {
    id: "level",
    label: "المستوى الحالي",
    type: "select",
    required: true,
    options: ["مبتدئ تمامًا", "لعبت قبل كده شوية", "بلعب في نادي أو أكاديمية", "مستوى متقدم"],
};

const notesField: FormField = {
    id: "notes",
    label: "ملاحظات إضافية",
    type: "textarea",
    placeholder: "أي تفاصيل تريد إضافتها (اختياري)",
};

export const academyForm: RegistrationFormDef = {
    id: "academy",
    title: "احجز تقييمك المجاني",
    description:
        "أكاديمية «العودة للسلة» للتدريب الخاص والمجموعات الصغيرة. املأ بياناتك وسيتواصل معك فريق الأكاديمية لتحديد موعد التقييم.",
    submitLabel: "إرسال طلب الحجز",
    bannerKey: serviceBannerKey("أكاديمية العودة للسلة"),
    asksAge: true,
    fields: [
        nameField,
        whatsappField,
        ageField,
        genderField,
        levelField,
        {
            id: "area",
            label: "المنطقة المفضلة للتدريب",
            type: "select",
            required: true,
            options: [
                "التجمع الخامس",
                "مدينة نصر",
                "المعادي",
                "٦ أكتوبر",
                "الشيخ زايد",
                "مصر الجديدة",
                "الجيزة",
                "منطقة أخرى",
            ],
        },
        notesField,
    ],
};

export const returnToBasketForm: RegistrationFormDef = {
    id: "return-to-basket",
    title: "ارجع للباسكت",
    description:
        "سجّل للعب المجتمعي والعودة إلى كرة السلة مع لاعبين في منطقتك ومستواك. بياناتك للتواصل والتنظيم فقط ولا تُنشر علنًا.",
    submitLabel: "إرسال التسجيل",
    bannerKey: serviceBannerKey("ارجع للباسكت"),
    asksAge: true,
    fields: [
        nameField,
        whatsappField,
        ageField,
        genderField,
        levelField,
        {
            id: "governorate",
            label: "المحافظة",
            type: "select",
            required: true,
            options: governorates27,
        },
        {
            id: "preferredTimes",
            label: "الأيام والأوقات المفضلة",
            type: "text",
            placeholder: "مثال: الجمعة والسبت مساءً",
        },
        notesField,
    ],
};

export const directoryForm: RegistrationFormDef = {
    id: "directory",
    title: "سجّل نفسك في الدليل",
    description:
        "للمدربين والحكام والإداريين والأندية والأكاديميات والملاعب. كل تسجيل يُراجَع قبل النشر، ولن تظهر بيانات التواصل الخاصة علنًا.",
    submitLabel: "إرسال التسجيل",
    bannerKey: serviceBannerKey("سجّل نفسك في الدليل"),
    fields: [
        {
            id: "kind",
            label: "نوع التسجيل",
            type: "select",
            required: true,
            options: ["مدرب", "حكم", "إداري", "نادي", "أكاديمية", "ملعب", "غير ذلك"],
        },
        nameField,
        whatsappField,
        {
            id: "email",
            label: "البريد الإلكتروني",
            type: "email",
            placeholder: "name@example.com",
            autoComplete: "email",
            dir: "ltr",
        },
        {
            id: "governorate",
            label: "المحافظة",
            type: "select",
            required: true,
            options: governorates27,
        },
        {
            id: "area",
            label: "المنطقة",
            type: "text",
            placeholder: "الحي أو المدينة",
        },
        {
            id: "bio",
            label: "نبذة / خبرة",
            type: "textarea",
            required: true,
            placeholder: "اكتب نبذة مختصرة عنك وخبرتك",
        },
        {
            id: "social",
            label: "روابط التواصل الاجتماعي",
            type: "text",
            placeholder: "روابط صفحاتك الرسمية (اختياري)",
            dir: "ltr",
        },
    ],
};

export const venueForm: RegistrationFormDef = {
    id: "venue",
    title: "سجّل ملعبك أو أكاديميتك",
    description:
        "أضف ملعبك أو أكاديميتك إلى الدليل. كل تسجيل يُراجَع قبل النشر، وبيانات التواصل الخاصة لا تظهر علنًا إلا بموافقتك.",
    submitLabel: "إرسال التسجيل",
    bannerKey: serviceBannerKey("سجّل ملعبك أو أكاديميتك"),
    fields: [
        {
            id: "name",
            label: "اسم المكان",
            type: "text",
            required: true,
            placeholder: "اسم الملعب أو الأكاديمية",
        },
        {
            id: "kind",
            label: "النوع",
            type: "select",
            required: true,
            options: ["ملعب", "أكاديمية"],
        },
        {
            id: "governorate",
            label: "المحافظة",
            type: "select",
            required: true,
            options: governorates27,
        },
        {
            id: "area",
            label: "المنطقة / العنوان",
            type: "text",
            required: true,
            placeholder: "الحي والعنوان بالتفصيل",
        },
        whatsappField,
        {
            id: "details",
            label: "المواعيد والأسعار والخدمات",
            type: "textarea",
            placeholder: "مواعيد العمل، أسعار الحجز أو الاشتراك، والخدمات المتاحة",
        },
        {
            id: "description",
            label: "وصف المكان",
            type: "textarea",
            placeholder: "نبذة عن المكان وإمكانياته (اختياري)",
        },
    ],
};

export const opportunityForm: RegistrationFormDef = {
    id: "opportunity",
    title: "انشر فرصة",
    description:
        "اختبارات، تجارب أداء، أو وظائف في كرة السلة. كل فرصة تُراجَع قبل النشر، ورقم التواصل لا يظهر علنًا إلا بموافقتك.",
    submitLabel: "إرسال الفرصة",
    bannerKey: serviceBannerKey("الفرص"),
    fields: [
        {
            id: "organization",
            label: "اسم النادي / الجهة",
            type: "text",
            required: true,
            placeholder: "اسم الجهة المنظمة",
        },
        {
            id: "kind",
            label: "نوع الفرصة",
            type: "select",
            required: true,
            options: ["اختبارات", "تجربة أداء", "وظيفة", "أخرى"],
        },
        {
            id: "ageGroup",
            label: "الفئة العمرية",
            type: "text",
            required: true,
            placeholder: "مثال: تحت 16 سنة",
        },
        {
            id: "gender",
            label: "النوع",
            type: "select",
            required: true,
            options: ["رجال", "سيدات", "الكل"],
        },
        {
            id: "governorate",
            label: "المحافظة",
            type: "select",
            required: true,
            options: governorates27,
        },
        {
            id: "date",
            label: "الموعد",
            type: "text",
            required: true,
            placeholder: "مثال: الجمعة القادمة الساعة 5 مساءً",
        },
        {
            id: "place",
            label: "المكان",
            type: "text",
            required: true,
            placeholder: "اسم الصالة أو الملعب وعنوانه",
        },
        whatsappField,
        {
            id: "details",
            label: "تفاصيل الفرصة",
            type: "textarea",
            required: true,
            placeholder: "شروط التقديم وطريقة الحضور وأي تفاصيل مهمة",
        },
    ],
};

export type FormValues = Record<string, string>;

/** Arabic-Indic/Persian digits -> ASCII, so «١٦» reads as age 16. */
export function normalizeFormDigits(value: string): string {
    return value
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export type FormErrors = Record<string, string>;

/** Egyptian mobile: 01 + 9 digits, optionally with +20 / 0020 prefix. */
export function isEgyptianMobile(value: string): boolean {
    const digits = normalizeFormDigits(value).replace(/[\s-]/g, "");
    return /^(01[0125]\d{8}|(\+20|0020)1[0125]\d{8})$/.test(digits);
}

export function isEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/**
 * Validates one submission against its definition. Returns Arabic error
 * messages keyed by field id; an empty object means valid. Guardian
 * consent is required whenever the stated age is under 18.
 */
export function validateSubmission(
    def: RegistrationFormDef,
    values: FormValues,
    consents: { privacy: boolean; guardian: boolean },
): FormErrors {
    const errors: FormErrors = {};

    for (const field of def.fields) {
        const value = (values[field.id] ?? "").trim();
        if (field.required && !value) {
            errors[field.id] = `«${field.label}» مطلوب.`;
            continue;
        }
        if (!value) continue;
        if (field.type === "tel" && !isEgyptianMobile(value)) {
            errors[field.id] = "اكتب رقم موبايل مصري صحيح من 11 رقمًا يبدأ بـ 01.";
        }
        if (field.type === "email" && !isEmail(value)) {
            errors[field.id] = "اكتب بريدًا إلكترونيًا صحيحًا.";
        }
        if (field.id === "age") {
            const age = Number(normalizeFormDigits(value));
            if (!Number.isInteger(age) || age < 4 || age > 90) {
                errors[field.id] = "اكتب سنًا صحيحًا.";
            }
        }
        if (field.type === "textarea" && value.length > 2000) {
            errors[field.id] = "النص طويل جدًا (2000 حرف كحد أقصى).";
        }
    }

    if (!consents.privacy) {
        errors.privacy = "لازم توافق على سياسة الخصوصية عشان نكمل.";
    }

    const age = Number(normalizeFormDigits((values.age ?? "").trim()));
    if (def.asksAge && Number.isInteger(age) && age > 0 && age < 18 && !consents.guardian) {
        errors.guardian = "لمن هم دون 18 سنة: لازم موافقة ولي الأمر.";
    }

    return errors;
}
