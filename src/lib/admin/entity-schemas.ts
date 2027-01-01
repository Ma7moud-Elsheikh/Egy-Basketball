// Server-side validation for admin entity writes (PUT /api/admin/entities).
//
// The dashboard forms already validate with src/lib/admin/schemas.ts, but
// the API must never trust the client: every entity arriving over HTTP is
// re-validated here against the domain shape in "@/types" before it can
// reach Postgres. Unknown fields are stripped, never stored.
//
// Pure module (no DB / Next imports) so it is unit tested directly.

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
import type { AdminCollection, AdminDataset } from "./types";

export const ADMIN_COLLECTIONS = [
    "governorates",
    "competitions",
    "seasons",
    "stages",
    "groups",
    "participations",
    "clubs",
    "teams",
    "venues",
    "matches",
    "newsCategories",
    "news",
] as const satisfies readonly AdminCollection[];

export function isAdminCollection(value: unknown): value is AdminCollection {
    return typeof value === "string" && (ADMIN_COLLECTIONS as readonly string[]).includes(value);
}

const id = z.string().trim().min(1, "المعرّف مطلوب.").max(200, "المعرّف طويل جدًا.");

// Imported team slugs can contain double hyphens (e.g. "premier-men--squad-…"),
// so this is looser than the form slug rule on purpose: existing records
// must stay editable. New slugs from the forms are stricter already.
const slug = z
    .string()
    .trim()
    .min(1, "الرابط المختصر (slug) مطلوب.")
    .max(200, "الرابط المختصر طويل جدًا.")
    .regex(
        /^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/,
        "الرابط المختصر يكون بحروف إنجليزية صغيرة وأرقام وشرطات فقط.",
    );

const text = (label: string, max = 500) =>
    z.string().trim().min(1, `${label} مطلوب.`).max(max, `${label} طويل جدًا.`);

const nullableText = (max = 2000) =>
    z
        .string()
        .max(max, "النص طويل جدًا.")
        .nullable()
        .optional()
        .transform((value) => {
            const trimmed = value?.trim();
            return trimmed ? trimmed : null;
        });

const nullableId = id
    .nullable()
    .optional()
    .transform((value) => value ?? null);

// Logo/image fields: remote https URL or site-relative /images path
// ONLY. Data URLs are refused server-side: storing one would write the
// image itself into Postgres and publish it to every visitor.
const nullableImage = z
    .union([
        z
            .string()
            .max(2000, "رابط الصورة طويل جدًا.")
            .regex(
                /^(https:\/\/\S+|\/images\/[\w./-]+)$/,
                "رابط الصورة غير صالح: الصور تُحفظ كرابط https أو مسار /images فقط.",
            ),
        z.literal(""),
    ])
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

const nullableUrl = z
    .union([
        z
            .string()
            .max(2000)
            .regex(/^https?:\/\/\S+$/, "الرابط غير صالح."),
        z.literal(""),
    ])
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

const dateTime = (label: string) =>
    z
        .string()
        .trim()
        .min(1, `${label} مطلوب.`)
        .refine((value) => !Number.isNaN(Date.parse(value)), `${label} غير صحيح.`);

const nullableDateTime = (label: string) =>
    dateTime(label)
        .nullable()
        .optional()
        .transform((value) => value ?? null);

const isoDate = z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "التاريخ يكون بصيغة YYYY-MM-DD.")
    .refine((value) => !Number.isNaN(Date.parse(value)), "التاريخ غير صحيح.");

const nullableIsoDate = isoDate
    .nullable()
    .optional()
    .transform((value) => value ?? null);

const order = z.number().int("الترتيب يكون عددًا صحيحًا.").min(0).max(100_000);

const score = z
    .number()
    .int("النتيجة تكون عددًا صحيحًا.")
    .min(0, "النتيجة لا تقل عن صفر.")
    .max(500, "النتيجة غير منطقية.")
    .nullable()
    .optional()
    .transform((value) => value ?? null);

const governorateSchema = z.object({
    id,
    slug,
    name: text("اسم المحافظة", 200),
});

const competitionSchema = z.object({
    id,
    slug,
    name: text("اسم البطولة", 300),
    nameEn: nullableText(300),
    gender: z.enum(GENDERS),
    scope: z.enum(COMPETITION_SCOPES),
    ageGroup: z
        .object({
            code: z
                .string()
                .trim()
                .min(1, "كود الفئة العمرية مطلوب.")
                .max(50)
                .regex(/^[a-z0-9-]+$/, "كود الفئة العمرية غير صالح."),
            label: text("اسم الفئة العمرية", 100),
        })
        .nullable()
        .optional()
        .transform((value) => value ?? null),
    governorateId: nullableId,
    logoUrl: nullableImage,
    description: nullableText(5000),
});

const seasonSchema = z.object({
    id,
    competitionId: id,
    label: text("اسم الموسم", 100),
    startDate: nullableIsoDate,
    endDate: nullableIsoDate,
    isCurrent: z.boolean().optional().default(false),
});

const scoringRulesSchema = z.object({
    winPoints: z.number().int().min(0).max(100),
    lossPoints: z.number().int().min(0).max(100),
    forfeitPoints: z.number().int().min(0).max(100),
    awardedWinPoints: z.number().int().min(0).max(100),
    awardedLossPoints: z.number().int().min(0).max(100),
});

const stageSchema = z
    .object({
        id,
        seasonId: id,
        name: text("اسم المرحلة", 300),
        type: z.enum(STAGE_TYPES),
        order,
        scoringRules: scoringRulesSchema,
        tieBreakers: z.array(z.enum(TIE_BREAKERS)).max(20),
        linkedStageId: nullableId,
    })
    .refine((stage) => stage.linkedStageId !== stage.id, {
        message: "المرحلة لا يمكن أن ترتبط بنفسها كدوري مرتبط.",
        path: ["linkedStageId"],
    });

const groupSchema = z.object({
    id,
    stageId: id,
    name: text("اسم المجموعة", 300),
    order,
    zones: z
        .array(
            z.object({
                kind: z.enum(STANDING_ZONE_KINDS),
                fromRank: z.number().int().min(1).max(1000),
                toRank: z.number().int().min(1).max(1000),
                label: nullableText(200),
            }),
        )
        .max(50)
        .optional()
        .default([]),
    isProvisional: z.boolean().optional().default(false),
    notes: z.array(z.string().max(1000)).max(100).optional().default([]),
});

const participationSchema = z.object({
    id,
    groupId: id,
    teamId: id,
});

const clubSchema = z.object({
    id,
    slug,
    name: text("اسم النادي", 300),
    nameIsRecorded: z.boolean().optional().default(true),
    regionLabel: nullableText(200),
    declaredTeamCount: z
        .number()
        .int()
        .min(0)
        .max(100_000)
        .nullable()
        .optional()
        .transform((value) => value ?? null),
    nameEn: nullableText(300),
    governorateId: nullableId,
    city: nullableText(200),
    description: nullableText(5000),
    logoUrl: nullableImage,
});

const teamSchema = z.object({
    id,
    slug,
    name: text("اسم الفريق", 300),
    nameEn: nullableText(300),
    shortName: nullableText(100),
    clubId: nullableId,
    country: nullableText(100),
    squadLabel: nullableText(100),
    logoUrl: nullableImage,
});

const venueSchema = z
    .object({
        id,
        slug,
        name: text("اسم الملعب", 300),
        // Domain type keeps address a string ("" = unknown, as in the
        // imported snapshot); the DB column is nullable and the row
        // mapping converts "" <-> null.
        address: z
            .string()
            .max(500, "العنوان طويل جدًا.")
            .nullable()
            .optional()
            .transform((value) => value?.trim() ?? ""),
        area: nullableText(200),
        // venues.governorate_id is NOT NULL: a venue always belongs to
        // a governorate (the public pages group venues by it).
        governorateId: id,
        latitude: z
            .number()
            .min(-90, "خط العرض بين -90 و90.")
            .max(90, "خط العرض بين -90 و90.")
            .nullable()
            .optional()
            .transform((value) => value ?? null),
        longitude: z
            .number()
            .min(-180, "خط الطول بين -180 و180.")
            .max(180, "خط الطول بين -180 و180.")
            .nullable()
            .optional()
            .transform((value) => value ?? null),
        mapUrl: nullableUrl,
        imageUrl: nullableImage,
        description: nullableText(5000),
        capacity: z
            .number()
            .int("السعة تكون عددًا صحيحًا.")
            .min(0, "السعة لا تقل عن صفر.")
            .max(1_000_000, "السعة غير منطقية.")
            .nullable()
            .optional()
            .transform((value) => value ?? null),
        courtType: z
            .enum(COURT_TYPES)
            .nullable()
            .optional()
            .transform((value) => value ?? null),
        surface: nullableText(200),
        facilities: z
            .array(z.string().trim().min(1).max(100))
            .max(50)
            .optional()
            .default([]),
        openingHours: nullableText(200),
    })
    .refine((venue) => (venue.latitude === null) === (venue.longitude === null), {
        message: "الإحداثيات تُدخل كاملة (خط العرض وخط الطول معًا) أو تُترك فارغة.",
        path: ["longitude"],
    });

const matchSchema = z
    .object({
        id,
        groupId: id,
        round: z
            .number()
            .int()
            .min(0)
            .max(100_000)
            .nullable()
            .optional()
            .transform((value) => value ?? null),
        homeTeamId: id,
        awayTeamId: id,
        venueId: nullableId,
        venueName: nullableText(300),
        startsAt: dateTime("موعد المباراة"),
        startsAtIsDateOnly: z.boolean().optional().default(false),
        status: z.enum(MATCH_STATUSES),
        statusNote: nullableText(1000),
        homeScore: score,
        awayScore: score,
        quarterScores: z
            .array(
                z.object({
                    home: z.number().int().min(0).max(500),
                    away: z.number().int().min(0).max(500),
                }),
            )
            .max(20)
            .nullable()
            .optional()
            .transform((value) => value ?? null),
        period: z
            .number()
            .int()
            .min(1)
            .max(20)
            .nullable()
            .optional()
            .transform((value) => value ?? null),
        postponedTo: nullableDateTime("الموعد الجديد"),
        forfeitedByTeamId: nullableId,
        sourceName: nullableText(300),
        sourceUrl: nullableUrl,
        // Accepted from the client for shape compatibility; the server
        // stamps its own updatedAt on write and ignores this value.
        updatedAt: dateTime("وقت التحديث").optional(),
    })
    .refine((match) => match.homeTeamId !== match.awayTeamId, {
        message: "الفريقين لازم يكونوا مختلفين.",
        path: ["awayTeamId"],
    });

const newsCategorySchema = z.object({
    id,
    slug,
    name: text("اسم التصنيف", 200),
});

const newsSchema = z.object({
    id,
    slug,
    title: text("عنوان الخبر", 500),
    excerpt: text("ملخص الخبر", 2000),
    body: nullableText(100_000),
    categoryId: id,
    competitionId: nullableId,
    clubId: nullableId,
    teamId: nullableId,
    imageUrl: nullableImage,
    publishedAt: dateTime("تاريخ النشر"),
    sourceName: nullableText(300),
    sourceUrl: nullableUrl,
});

const ENTITY_SCHEMAS = {
    governorates: governorateSchema,
    competitions: competitionSchema,
    seasons: seasonSchema,
    stages: stageSchema,
    groups: groupSchema,
    participations: participationSchema,
    clubs: clubSchema,
    teams: teamSchema,
    venues: venueSchema,
    matches: matchSchema,
    newsCategories: newsCategorySchema,
    news: newsSchema,
} as const;

export type AdminEntity<C extends AdminCollection = AdminCollection> = AdminDataset[C][number];

export type ParseAdminEntityResult<C extends AdminCollection> =
    { ok: true; entity: AdminEntity<C> } | { ok: false; error: string };

/**
 * Validates one untrusted entity for `collection`. On failure returns the
 * first Arabic issue message (safe to show in the dashboard toast).
 */
export function parseAdminEntity<C extends AdminCollection>(
    collection: C,
    value: unknown,
): ParseAdminEntityResult<C> {
    const result = ENTITY_SCHEMAS[collection].safeParse(value);
    if (!result.success) {
        const issue = result.error.issues[0];
        return {
            ok: false,
            error: issue?.message ?? "بيانات العنصر غير صالحة.",
        };
    }
    // The schemas mirror AdminDataset[C][number] field by field; the one
    // deliberate difference is Match.updatedAt, which the server stamps.
    return { ok: true, entity: result.data as AdminEntity<C> };
}
