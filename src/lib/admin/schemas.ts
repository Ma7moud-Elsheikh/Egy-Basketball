// Zod schemas for the admin dashboard forms (react-hook-form + zodResolver).
// Field names mirror the domain entities in "@/types" so a validated form
// maps onto an entity with minimal reshaping. All messages are Arabic.
// Optional entity fields are `.nullable().optional()`: the form may send
// null (cleared) or omit them; the UI normalizes to null when saving.

import { z } from "zod";
import {
    COMPETITION_SCOPES,
    COURT_TYPES,
    GENDERS,
    MATCH_STATUSES,
    STAGE_TYPES,
    STANDING_ZONE_KINDS,
    TIE_BREAKERS,
} from "@/types";

// ---------------------------------------------------------------------------
// Shared field helpers
// ---------------------------------------------------------------------------

const requiredId = (label: string) => z.string().trim().min(1, `اختر ${label}.`);

const requiredText = (label: string, max = 200) =>
    z.string().trim().min(1, `${label} مطلوب.`).max(max, `${label} طويل جدًا (الحد ${max} حرف).`);

const optionalText = (max = 500) =>
    z.string().trim().max(max, `النص طويل جدًا (الحد ${max} حرف).`).nullable().optional();

/** Slugs in the dataset are lowercase Latin kebab-case (checked in the seed). */
const slug = z
    .string()
    .trim()
    .min(
        1,
        "الرابط المختصر (slug) مطلوب — اكتبه بحروف إنجليزية (مثل premier-men)، أو اكتب الاسم بالإنجليزية وهيتولد منه تلقائيًا.",
    )
    .max(120, "الرابط المختصر طويل جدًا.")
    .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "الرابط المختصر يكون بحروف إنجليزية صغيرة وأرقام وشرطات فقط، مثل premier-men.",
    );

const optionalUrl = z
    .union([
        z.literal(""),
        z
            .url("أدخل رابطًا صحيحًا يبدأ بـ https://")
            .refine(
                (value) => value.startsWith("https://") || value.startsWith("http://"),
                "أدخل رابطًا صحيحًا يبدأ بـ https://",
            ),
        // Local image paths from the delivered package (public/images/...),
        // seeded into logo/image fields; they are site-relative, not URLs.
        z.string().regex(/^\/images\/[\w./-]+$/, "أدخل رابطًا صحيحًا يبدأ بـ https://"),
        // NOTE: data URLs are deliberately NOT accepted. An image is a
        // URL (cloud storage) or a site path; embedding the image in
        // the database published it to everyone while claiming
        // device-only storage.
    ])
    .nullable()
    .optional();

const dateTimeString = (label: string) =>
    z
        .string()
        .trim()
        .min(1, `${label} مطلوب.`)
        .refine((value) => !Number.isNaN(Date.parse(value)), `${label} غير صحيح.`);

const optionalDateTime = (label: string) =>
    z
        .string()
        .trim()
        .refine((value) => value === "" || !Number.isNaN(Date.parse(value)), `${label} غير صحيح.`)
        .nullable()
        .optional();

const order = z
    .number({ error: "الترتيب مطلوب." })
    .int("الترتيب يكون عددًا صحيحًا.")
    .min(1, "الترتيب يبدأ من 1.");

// ---------------------------------------------------------------------------
// Match
// ---------------------------------------------------------------------------

/** Statuses that carry a final score (appeal keeps its score for display). */
const SCORED_STATUSES = ["finished", "forfeit", "awarded", "appeal_pending"] as const;

const score = (label: string) =>
    z
        .number({ error: `${label} مطلوبة.` })
        .int(`${label} تكون عددًا صحيحًا.`)
        .min(0, `${label} لا تقل عن صفر.`)
        .max(300, `${label} غير منطقية (أكثر من 300).`)
        .nullable()
        .optional();

export const matchFormSchema = z
    .object({
        // Cascading selectors in the form (competition > season > stage >
        // group). Not Match fields themselves; groupId is what gets saved.
        competitionId: z.string().trim().optional(),
        seasonId: z.string().trim().optional(),
        stageId: z.string().trim().optional(),
        groupId: requiredId("المجموعة"),
        round: z
            .number()
            .int("رقم الجولة يكون عددًا صحيحًا.")
            .min(1, "رقم الجولة يبدأ من 1.")
            .nullable()
            .optional(),
        homeTeamId: requiredId("الفريق صاحب الأرض"),
        awayTeamId: requiredId("الفريق الضيف"),
        venueName: optionalText(200),
        startsAt: dateTimeString("موعد المباراة"),
        startsAtIsDateOnly: z.boolean().optional(),
        status: z.enum(MATCH_STATUSES, { error: "اختر حالة المباراة." }),
        statusNote: optionalText(300),
        homeScore: score("نتيجة صاحب الأرض"),
        awayScore: score("نتيجة الضيف"),
        period: z
            .number()
            .int("رقم الفترة يكون عددًا صحيحًا.")
            .min(1, "رقم الفترة يبدأ من 1.")
            .max(10, "رقم الفترة غير منطقي.")
            .nullable()
            .optional(),
        postponedTo: optionalDateTime("الموعد الجديد بعد التأجيل"),
        forfeitedByTeamId: z.string().trim().nullable().optional(),
        sourceName: optionalText(200),
        sourceUrl: optionalUrl,
    })
    .superRefine((values, ctx) => {
        const issue = (path: string, message: string) =>
            ctx.addIssue({ code: "custom", path: [path], message });

        if (values.homeTeamId && values.homeTeamId === values.awayTeamId) {
            issue("awayTeamId", "لا يمكن أن يلعب الفريق ضد نفسه: اختر فريقين مختلفين.");
        }

        const isScored = (SCORED_STATUSES as readonly string[]).includes(values.status);
        const hasHome = values.homeScore !== null && values.homeScore !== undefined;
        const hasAway = values.awayScore !== null && values.awayScore !== undefined;

        if (isScored) {
            if (!hasHome) issue("homeScore", "النتيجة مطلوبة لهذه الحالة.");
            if (!hasAway) issue("awayScore", "النتيجة مطلوبة لهذه الحالة.");
            if (hasHome && hasAway && values.homeScore === values.awayScore) {
                issue("awayScore", "لا يوجد تعادل في كرة السلة: النتيجتان لا تتساويان.");
            }
        } else if (values.status !== "live" && (hasHome || hasAway)) {
            // Scheduled / postponed / cancelled matches carry no score yet
            // (see the Match type). Live matches may carry a running score.
            issue("homeScore", "امسح النتيجة: هذه الحالة لا تحمل نتيجة بعد.");
        }

        const forfeiter = values.forfeitedByTeamId?.trim() ? values.forfeitedByTeamId : null;
        if (values.status === "forfeit" && !forfeiter) {
            issue("forfeitedByTeamId", "حدد الفريق المنسحب.");
        }
        if (forfeiter && forfeiter !== values.homeTeamId && forfeiter !== values.awayTeamId) {
            issue("forfeitedByTeamId", "الفريق المنسحب لازم يكون أحد فريقي المباراة.");
        }
        if (forfeiter && values.status !== "forfeit" && values.status !== "awarded") {
            issue(
                "forfeitedByTeamId",
                "الفريق المنسحب يُسجَّل فقط في حالتي الانسحاب أو الفوز بقرار.",
            );
        }
        if (
            values.status === "forfeit" &&
            forfeiter &&
            hasHome &&
            hasAway &&
            values.homeScore !== values.awayScore
        ) {
            const forfeiterScore =
                forfeiter === values.homeTeamId ? values.homeScore : values.awayScore;
            const winnerScore =
                forfeiter === values.homeTeamId ? values.awayScore : values.homeScore;
            if ((forfeiterScore ?? 0) > (winnerScore ?? 0)) {
                issue("forfeitedByTeamId", "نتيجة المنسحب لا يمكن أن تكون أكبر من نتيجة الفائز.");
            }
        }

        if (values.status === "postponed") {
            const hasNewTime = Boolean(values.postponedTo?.trim());
            const hasNote = Boolean(values.statusNote?.trim());
            if (!hasNewTime && !hasNote) {
                issue("statusNote", "للمباراة المؤجلة: اكتب سبب التأجيل أو حدد الموعد الجديد.");
            }
            if (
                hasNewTime &&
                !Number.isNaN(Date.parse(values.startsAt)) &&
                Date.parse(values.postponedTo as string) <= Date.parse(values.startsAt)
            ) {
                issue("postponedTo", "الموعد الجديد لازم يكون بعد الموعد الأصلي.");
            }
        }
    });

export type MatchFormValues = z.infer<typeof matchFormSchema>;

// ---------------------------------------------------------------------------
// Competition / season / stage / group
// ---------------------------------------------------------------------------

export const competitionFormSchema = z
    .object({
        name: requiredText("اسم البطولة"),
        slug,
        nameEn: optionalText(200),
        gender: z.enum(GENDERS, { error: "اختر الفئة (رجال/سيدات)." }),
        scope: z.enum(COMPETITION_SCOPES, { error: "اختر نطاق البطولة." }),
        ageGroup: z
            .object({
                code: requiredText("كود الفئة العمرية", 20),
                label: requiredText("اسم الفئة العمرية", 60),
            })
            .nullable()
            .optional(),
        governorateId: z.string().trim().nullable().optional(),
        logoUrl: optionalUrl,
        description: optionalText(2000),
    })
    .superRefine((values, ctx) => {
        // Per the Competition type: governorateId is set for regional
        // competitions and null for national/international ones.
        if (values.scope === "regional" && !values.governorateId?.trim()) {
            ctx.addIssue({
                code: "custom",
                path: ["governorateId"],
                message: "بطولة المنطقة لازم ترتبط بمحافظة.",
            });
        }
        if (values.scope !== "regional" && values.governorateId?.trim()) {
            ctx.addIssue({
                code: "custom",
                path: ["governorateId"],
                message: "البطولات على مستوى الجمهورية والدولية لا ترتبط بمحافظة واحدة.",
            });
        }
    });

export type CompetitionFormValues = z.infer<typeof competitionFormSchema>;

export const seasonFormSchema = z
    .object({
        competitionId: requiredId("البطولة"),
        label: requiredText("اسم الموسم", 60),
        startDate: optionalDateTime("تاريخ بداية الموسم"),
        endDate: optionalDateTime("تاريخ نهاية الموسم"),
        isCurrent: z.boolean(),
    })
    .superRefine((values, ctx) => {
        if (
            values.startDate?.trim() &&
            values.endDate?.trim() &&
            Date.parse(values.endDate) < Date.parse(values.startDate)
        ) {
            ctx.addIssue({
                code: "custom",
                path: ["endDate"],
                message: "تاريخ نهاية الموسم لا يكون قبل بدايته.",
            });
        }
    });

export type SeasonFormValues = z.infer<typeof seasonFormSchema>;

const points = (label: string) =>
    z
        .number({ error: `${label} مطلوبة.` })
        .min(0, `${label} لا تقل عن صفر.`)
        .max(10, `${label} غير منطقية (أكثر من 10).`);

export const stageFormSchema = z.object({
    seasonId: requiredId("الموسم"),
    name: requiredText("اسم المرحلة"),
    type: z.enum(STAGE_TYPES, { error: "اختر نوع المرحلة." }),
    order,
    scoringRules: z.object({
        winPoints: points("نقاط الفوز"),
        lossPoints: points("نقاط الخسارة"),
        forfeitPoints: points("نقاط الانسحاب"),
        awardedWinPoints: points("نقاط الفوز بقرار"),
        awardedLossPoints: points("نقاط الخسارة بقرار"),
    }),
    tieBreakers: z
        .array(z.enum(TIE_BREAKERS, { error: "معيار كسر تعادل غير معروف." }))
        .min(1, "اختر معيار كسر تعادل واحدًا على الأقل."),
    linkedStageId: z.string().trim().nullable().optional(),
});

export type StageFormValues = z.infer<typeof stageFormSchema>;

export const groupFormSchema = z.object({
    stageId: requiredId("المرحلة"),
    name: requiredText("اسم المجموعة"),
    order,
    zones: z
        .array(
            z
                .object({
                    kind: z.enum(STANDING_ZONE_KINDS, { error: "اختر نوع المنطقة." }),
                    fromRank: order,
                    toRank: order,
                    label: optionalText(100),
                })
                .superRefine((zone, ctx) => {
                    if (zone.toRank < zone.fromRank) {
                        ctx.addIssue({
                            code: "custom",
                            path: ["toRank"],
                            message: "نهاية المنطقة لا تكون قبل بدايتها.",
                        });
                    }
                }),
        )
        .optional(),
    isProvisional: z.boolean(),
    notes: z.array(z.string().trim().max(500, "الملحوظة طويلة جدًا.")).optional(),
});

export type GroupFormValues = z.infer<typeof groupFormSchema>;

// ---------------------------------------------------------------------------
// Club / team / participation / governorate
// ---------------------------------------------------------------------------

export const clubFormSchema = z.object({
    name: requiredText("اسم النادي"),
    slug,
    nameEn: optionalText(200),
    governorateId: z.string().trim().nullable().optional(),
    city: optionalText(100),
    regionLabel: optionalText(100),
    declaredTeamCount: z
        .number()
        .int("عدد الفرق يكون عددًا صحيحًا.")
        .min(0, "عدد الفرق لا يقل عن صفر.")
        .nullable()
        .optional(),
    description: optionalText(2000),
    logoUrl: optionalUrl,
});

export type ClubFormValues = z.infer<typeof clubFormSchema>;

export const teamFormSchema = z.object({
    name: requiredText("اسم الفريق"),
    slug,
    nameEn: optionalText(200),
    shortName: optionalText(60),
    clubId: z.string().trim().nullable().optional(),
    country: optionalText(100),
    squadLabel: optionalText(100),
    logoUrl: optionalUrl,
});

export type TeamFormValues = z.infer<typeof teamFormSchema>;

export const venueFormSchema = z
    .object({
        name: requiredText("اسم الملعب"),
        slug,
        // venues.governorate_id is NOT NULL, unlike clubs: required.
        governorateId: requiredId("المحافظة"),
        address: optionalText(300),
        area: optionalText(100),
        latitude: z
            .number({ error: "خط العرض يكون رقمًا." })
            .min(-90, "خط العرض بين -90 و90.")
            .max(90, "خط العرض بين -90 و90.")
            .nullable()
            .optional(),
        longitude: z
            .number({ error: "خط الطول يكون رقمًا." })
            .min(-180, "خط الطول بين -180 و180.")
            .max(180, "خط الطول بين -180 و180.")
            .nullable()
            .optional(),
        mapUrl: optionalUrl,
        imageUrl: optionalUrl,
        description: optionalText(2000),
        capacity: z
            .number()
            .int("السعة تكون عددًا صحيحًا.")
            .min(0, "السعة لا تقل عن صفر.")
            .max(1_000_000, "السعة غير منطقية.")
            .nullable()
            .optional(),
        courtType: z.enum(COURT_TYPES).nullable().optional(),
        surface: optionalText(100),
        // Edited as one comma-separated text field; the screen splits
        // it into the facilities array the entity carries.
        facilitiesText: optionalText(500),
        openingHours: optionalText(100),
    })
    .superRefine((values, ctx) => {
        const hasLat = values.latitude !== null && values.latitude !== undefined;
        const hasLng = values.longitude !== null && values.longitude !== undefined;
        if (hasLat !== hasLng) {
            ctx.addIssue({
                code: "custom",
                path: [hasLat ? "longitude" : "latitude"],
                message: "الإحداثيات تُدخل كاملة (خط العرض وخط الطول معًا) أو تُترك فارغة.",
            });
        }
    });

export type VenueFormValues = z.infer<typeof venueFormSchema>;

export const participationFormSchema = z.object({
    groupId: requiredId("المجموعة"),
    teamId: requiredId("الفريق"),
});

export type ParticipationFormValues = z.infer<typeof participationFormSchema>;

export const governorateFormSchema = z.object({
    name: requiredText("اسم المحافظة", 100),
    slug,
});

export type GovernorateFormValues = z.infer<typeof governorateFormSchema>;

// ---------------------------------------------------------------------------
// News
// ---------------------------------------------------------------------------

export const newsCategoryFormSchema = z.object({
    name: requiredText("اسم التصنيف", 100),
    slug,
});

export type NewsCategoryFormValues = z.infer<typeof newsCategoryFormSchema>;

export const newsFormSchema = z.object({
    title: requiredText("عنوان الخبر", 300),
    slug,
    excerpt: requiredText("ملخص الخبر", 500),
    body: optionalText(20000),
    categoryId: requiredId("تصنيف الخبر"),
    competitionId: z.string().trim().nullable().optional(),
    clubId: z.string().trim().nullable().optional(),
    teamId: z.string().trim().nullable().optional(),
    imageUrl: optionalUrl,
    publishedAt: dateTimeString("تاريخ النشر"),
    sourceName: optionalText(200),
    sourceUrl: optionalUrl,
});

export type NewsFormValues = z.infer<typeof newsFormSchema>;
