"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useRef, useState } from "react";
import {
    Controller,
    useFieldArray,
    useForm,
    useWatch,
    type Resolver,
} from "react-hook-form";
import { Button } from "@/components/ui/button";
import { ImageUploadField } from "./image-upload";
import {
    competitionFormSchema,
    groupFormSchema,
    participationFormSchema,
    seasonFormSchema,
    stageFormSchema,
} from "@/lib/admin/schemas";
import {
    competitionScopeLabels,
    stageTypeLabels,
    standingZoneLabels,
    tieBreakerLabels,
} from "@/lib/labels";
import {
    COMPETITION_SCOPES,
    GENDERS,
    STAGE_TYPES,
    STANDING_ZONE_KINDS,
    TIE_BREAKERS,
    type Competition,
    type CompetitionScope,
    type Gender,
    type Group,
    type Season,
    type Stage,
    type StageType,
    type StandingZoneKind,
    type TieBreaker,
} from "@/types";
import { savedWhere, useAdmin } from "./admin-provider";
import { CascadeFields, emptyCascade, type CascadeValue } from "./cascade-fields";
import {
    deriveSlug,
    groupContextLabel,
    newAdminId,
    textOrNull,
} from "./helpers";
import {
    Field,
    Modal,
    SearchableSelect,
    SelectField,
    inputClasses,
    pendingSelectionMessage,
} from "./ui";

// Add/edit forms for the competition hierarchy. Field names mirror the
// core zod schemas; cascade selects (competition/season) are UI-only
// helpers that resolve the parent id the schema actually validates.

function FormActions({
    submitLabel,
    onClose,
}: {
    submitLabel: string;
    onClose: () => void;
}) {
    return (
        <div className="flex flex-wrap gap-3 border-t border-white/10 pt-5">
            <Button type="submit">{submitLabel}</Button>
            <Button variant="secondary" onClick={onClose}>
                إلغاء
            </Button>
        </div>
    );
}

function TextInput({
    label,
    value,
    onChange,
    error,
    hint,
    dir,
    type = "text",
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    error?: string;
    hint?: string;
    dir?: "ltr";
    type?: string;
}) {
    return (
        <Field label={label} error={error} hint={hint}>
            <input
                type={type}
                dir={dir}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                className={`${inputClasses} ${dir === "ltr" ? "text-start" : ""}`}
            />
        </Field>
    );
}

function NumberInput({
    label,
    value,
    onChange,
    error,
    hint,
    min,
}: {
    label: string;
    value: number | null;
    onChange: (value: number | null) => void;
    error?: string;
    hint?: string;
    min?: number;
}) {
    return (
        <Field label={label} error={error} hint={hint}>
            <input
                type="number"
                inputMode="numeric"
                min={min}
                value={value ?? ""}
                onChange={(event) => {
                    const raw = event.target.value.trim();
                    onChange(raw === "" ? null : Number(raw));
                }}
                className={`${inputClasses} font-score tabular-nums`}
            />
        </Field>
    );
}

// ---------------------------------------------------------------------------
// Competition
// ---------------------------------------------------------------------------

type CompetitionFormValues = {
    name: string;
    slug: string;
    nameEn: string;
    gender: Gender;
    scope: CompetitionScope;
    ageGroup: { code: string; label: string } | null;
    governorateId: string | null;
    logoUrl: string;
    description: string;
};

export function CompetitionForm({
    competition,
    onClose,
}: {
    competition: Competition | null;
    onClose: () => void;
}) {
    const { dataset, mode, upsert, toast } = useAdmin();
    const slugTouched = useRef(Boolean(competition));

    const form = useForm<CompetitionFormValues>({
        resolver: zodResolver(
            competitionFormSchema,
        ) as Resolver<CompetitionFormValues>,
        defaultValues: {
            name: competition?.name ?? "",
            slug: competition?.slug ?? "",
            nameEn: competition?.nameEn ?? "",
            gender: competition?.gender ?? "male",
            scope: competition?.scope ?? "national",
            ageGroup: competition?.ageGroup ?? null,
            governorateId: competition?.governorateId ?? null,
            logoUrl: competition?.logoUrl ?? "",
            description: competition?.description ?? "",
        },
    });
    const { control, handleSubmit, setValue, getValues, setError, formState } = form;
    const errors = formState.errors;
    // Scope mirrored in local state, updated in the scope select's own
    // onChange: the governorate select's disabled flag must not depend
    // on useWatch alone (retry4/6258: at scope «منطقة» every
    // governorate option stayed disabled while the schema already saw
    // regional and refused the save for the missing governorate).
    const [scope, setScope] = useState<CompetitionScope>(
        competition?.scope ?? "national",
    );
    const ageGroup = useWatch({ control, name: "ageGroup" });

    if (!dataset) return null;

    async function onSubmit(values: CompetitionFormValues) {
        const entity: Competition = {
            id: competition?.id ?? newAdminId("competition"),
            slug: values.slug.trim(),
            name: values.name.trim(),
            nameEn: textOrNull(values.nameEn),
            gender: values.gender,
            scope: values.scope,
            ageGroup: values.ageGroup
                ? {
                      code: values.ageGroup.code.trim(),
                      label: values.ageGroup.label.trim(),
                  }
                : null,
            governorateId:
                values.scope === "regional" ? values.governorateId : null,
            logoUrl: textOrNull(values.logoUrl),
            description: textOrNull(values.description),
        };
        if (
            !(await upsert("competitions", entity, entity.name, (info) => {
                    if (info.field === "slug")
                        setError("slug", { message: info.message });
                }))
        )
            return;
        toast(
            competition
                ? `اتحفظ تعديل بطولة «${entity.name}» ${savedWhere(mode)}.`
                : `اتضافت بطولة «${entity.name}» ${savedWhere(mode)}. أضف لها موسمًا من تبويب المواسم.`,
        );
        onClose();
    }

    return (
        <Modal
            title={competition ? "تعديل بطولة" : "إضافة بطولة"}
            onClose={onClose}
            wide
        >
            <form
                onSubmit={handleSubmit(onSubmit)}
                className="flex flex-col gap-5"
                noValidate
            >
                <div className="grid gap-4 sm:grid-cols-2">
                    <Controller
                        control={control}
                        name="name"
                        render={({ field }) => (
                            <TextInput
                                label="اسم البطولة"
                                value={field.value}
                                error={errors.name?.message}
                                onChange={(value) => {
                                    field.onChange(value);
                                    if (!slugTouched.current) {
                                        setValue(
                                            "slug",
                                            deriveSlug(value, getValues("nameEn")),
                                        );
                                    }
                                }}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="slug"
                        render={({ field }) => (
                            <TextInput
                                label="الرابط المختصر (slug)"
                                value={field.value}
                                dir="ltr"
                                error={errors.slug?.message}
                                hint="حروف إنجليزية صغيرة وأرقام وشرطات فقط. بيتولد من الاسم بالإنجليزية لو موجود؛ لو الاسم عربي بس، اكتبه هنا بالإنجليزية."
                                onChange={(value) => {
                                    slugTouched.current = true;
                                    field.onChange(value);
                                }}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="nameEn"
                        render={({ field }) => (
                            <TextInput
                                label="الاسم بالإنجليزية (اختياري)"
                                value={field.value}
                                dir="ltr"
                                error={errors.nameEn?.message}
                                onChange={(value) => {
                                    field.onChange(value);
                                    if (!slugTouched.current) {
                                        setValue(
                                            "slug",
                                            deriveSlug(getValues("name"), value),
                                        );
                                    }
                                }}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="gender"
                        render={({ field }) => (
                            <SelectField
                                label="الفئة"
                                value={field.value}
                                error={errors.gender?.message}
                                options={GENDERS.map((gender) => ({
                                    value: gender,
                                    label:
                                        gender === "male"
                                            ? "رجال / بنين"
                                            : "سيدات / بنات",
                                }))}
                                onChange={(value) =>
                                    field.onChange(value as Gender)
                                }
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="scope"
                        render={({ field }) => (
                            <SelectField
                                label="نطاق البطولة"
                                value={field.value}
                                error={errors.scope?.message}
                                options={COMPETITION_SCOPES.map((item) => ({
                                    value: item,
                                    label: competitionScopeLabels[item],
                                }))}
                                onChange={(value) => {
                                    field.onChange(value as CompetitionScope);
                                    setScope(value as CompetitionScope);
                                    if (value !== "regional") {
                                        setValue("governorateId", null);
                                    }
                                }}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="governorateId"
                        render={({ field }) => (
                            <SelectField
                                label="المحافظة (لبطولات المناطق)"
                                value={field.value ?? ""}
                                placeholder="اختر المحافظة"
                                hint={
                                    scope === "regional"
                                        ? "اختر محافظة المنطقة — مطلوبة لحفظ بطولة المنطقة."
                                        : "تتفعّل لما يكون نطاق البطولة «منطقة»."
                                }
                                disabled={scope !== "regional"}
                                error={errors.governorateId?.message}
                                options={dataset.governorates.map(
                                    (governorate) => ({
                                        value: governorate.id,
                                        label: governorate.name,
                                    }),
                                )}
                                onChange={(value) =>
                                    field.onChange(value || null)
                                }
                            />
                        )}
                    />
                </div>

                <div className="rounded-card border border-white/10 bg-navy-900/50 p-4">
                    <label className="flex min-h-11 items-center gap-3 font-medium text-ink-soft">
                        <input
                            type="checkbox"
                            checked={ageGroup !== null}
                            onChange={(event) =>
                                setValue(
                                    "ageGroup",
                                    event.target.checked
                                        ? { code: "", label: "" }
                                        : null,
                                )
                            }
                            className="size-5 accent-[#f26a1b]"
                        />
                        بطولة فئة عمرية (ناشئين) — بدون تفعيلها البطولة للكبار
                    </label>
                    {ageGroup !== null ? (
                        <div className="mt-3 grid gap-4 sm:grid-cols-2">
                            <TextInput
                                label="كود الفئة (مثل u18)"
                                value={ageGroup.code}
                                dir="ltr"
                                error={errors.ageGroup?.code?.message}
                                onChange={(code) =>
                                    setValue("ageGroup", {
                                        code,
                                        label: ageGroup.label,
                                    })
                                }
                            />
                            <TextInput
                                label="اسم الفئة (مثل تحت 18 سنة)"
                                value={ageGroup.label}
                                error={errors.ageGroup?.label?.message}
                                onChange={(label) =>
                                    setValue("ageGroup", {
                                        code: ageGroup.code,
                                        label,
                                    })
                                }
                            />
                        </div>
                    ) : null}
                </div>

                <Controller
                    control={control}
                    name="logoUrl"
                    render={({ field }) => (
                        <ImageUploadField
                            label="شعار البطولة — ارفع من جهازك أو رابط"
                            value={field.value}
                            onChange={field.onChange}
                            error={errors.logoUrl?.message}
                        />
                    )}
                />
                <Controller
                    control={control}
                    name="description"
                    render={({ field }) => (
                        <Field
                            label="وصف البطولة (اختياري)"
                            error={errors.description?.message}
                        >
                            <textarea
                                rows={3}
                                value={field.value}
                                onChange={field.onChange}
                                className={inputClasses}
                            />
                        </Field>
                    )}
                />
                <FormActions
                    submitLabel={competition ? "حفظ التعديل" : "إضافة البطولة"}
                    onClose={onClose}
                />
            </form>
        </Modal>
    );
}

// ---------------------------------------------------------------------------
// Season
// ---------------------------------------------------------------------------

type SeasonFormValues = {
    competitionId: string;
    label: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
};

export function SeasonForm({
    season,
    presetCompetitionId,
    onClose,
}: {
    season: Season | null;
    presetCompetitionId?: string;
    onClose: () => void;
}) {
    const { dataset, mode, upsert, toast } = useAdmin();

    const form = useForm<SeasonFormValues>({
        resolver: zodResolver(seasonFormSchema) as Resolver<SeasonFormValues>,
        defaultValues: {
            competitionId: season?.competitionId ?? presetCompetitionId ?? "",
            label: season?.label ?? "",
            startDate: season?.startDate ?? "",
            endDate: season?.endDate ?? "",
            isCurrent: season?.isCurrent ?? false,
        },
    });
    const { control, handleSubmit, setError, formState } = form;
    const errors = formState.errors;

    if (!dataset) return null;

    async function onSubmit(values: SeasonFormValues) {
        const entity: Season = {
            id: season?.id ?? newAdminId("season"),
            competitionId: values.competitionId,
            label: values.label.trim(),
            startDate: textOrNull(values.startDate),
            endDate: textOrNull(values.endDate),
            isCurrent: values.isCurrent,
        };
        if (
            !(await upsert("seasons", entity, `موسم ${entity.label}`, (info) => {
                if (info.field === "label")
                    setError("label", { message: info.message });
            }))
        )
            return;
        toast(
            season
                ? `اتحفظ تعديل موسم «${entity.label}» ${savedWhere(mode)}.`
                : `اتضاف موسم «${entity.label}» ${savedWhere(mode)}.`,
        );
        onClose();
    }

    return (
        <Modal
            title={season ? "تعديل موسم" : "إضافة موسم"}
            onClose={onClose}
        >
            <form
                onSubmit={handleSubmit(onSubmit)}
                className="flex flex-col gap-5"
                noValidate
            >
                <Controller
                    control={control}
                    name="competitionId"
                    render={({ field }) => (
                        <SelectField
                            label="البطولة"
                            value={field.value}
                            placeholder="اختر البطولة"
                            error={errors.competitionId?.message}
                            options={dataset.competitions.map(
                                (competition) => ({
                                    value: competition.id,
                                    label: competition.name,
                                }),
                            )}
                            onChange={field.onChange}
                        />
                    )}
                />
                <div className="grid gap-4 sm:grid-cols-3">
                    <Controller
                        control={control}
                        name="label"
                        render={({ field }) => (
                            <TextInput
                                label="اسم الموسم (مثل 2026/2027)"
                                value={field.value}
                                error={errors.label?.message}
                                onChange={field.onChange}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="startDate"
                        render={({ field }) => (
                            <Field
                                label="تاريخ البداية (اختياري)"
                                error={errors.startDate?.message}
                            >
                                <input
                                    type="date"
                                    value={field.value}
                                    onChange={field.onChange}
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                    <Controller
                        control={control}
                        name="endDate"
                        render={({ field }) => (
                            <Field
                                label="تاريخ النهاية (اختياري)"
                                error={errors.endDate?.message}
                            >
                                <input
                                    type="date"
                                    value={field.value}
                                    onChange={field.onChange}
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                </div>
                <Controller
                    control={control}
                    name="isCurrent"
                    render={({ field }) => (
                        <label className="flex min-h-11 items-center gap-3 text-ink-soft">
                            <input
                                type="checkbox"
                                checked={field.value}
                                onChange={(event) =>
                                    field.onChange(event.target.checked)
                                }
                                className="size-5 accent-[#f26a1b]"
                            />
                            ده الموسم الحالي للبطولة
                        </label>
                    )}
                />
                <FormActions
                    submitLabel={season ? "حفظ التعديل" : "إضافة الموسم"}
                    onClose={onClose}
                />
            </form>
        </Modal>
    );
}

// ---------------------------------------------------------------------------
// Stage
// ---------------------------------------------------------------------------

type StageFormValues = {
    seasonId: string;
    name: string;
    type: StageType;
    order: number | null;
    scoringRules: {
        winPoints: number | null;
        lossPoints: number | null;
        forfeitPoints: number | null;
        awardedWinPoints: number | null;
        awardedLossPoints: number | null;
    };
    tieBreakers: TieBreaker[];
    linkedStageId: string | null;
};

const SCORING_FIELDS = [
    { key: "winPoints", label: "نقاط الفوز" },
    { key: "lossPoints", label: "نقاط الخسارة" },
    { key: "forfeitPoints", label: "نقاط الانسحاب" },
    { key: "awardedWinPoints", label: "نقاط الفوز بقرار" },
    { key: "awardedLossPoints", label: "نقاط الخسارة بقرار" },
] as const;

export function StageForm({
    stage,
    preset,
    onClose,
}: {
    stage: Stage | null;
    preset?: CascadeValue;
    onClose: () => void;
}) {
    const { dataset, indexes, mode, upsert, toast } = useAdmin();

    const initialCascade = useMemo<CascadeValue>(() => {
        if (stage && indexes) {
            const season = indexes.seasonOfStage.get(stage.id);
            const competition = season
                ? indexes.competitionOfSeason.get(season.id)
                : undefined;
            return {
                competitionId: competition?.id ?? "",
                seasonId: stage.seasonId,
                stageId: "",
                groupId: "",
            };
        }
        return preset ?? emptyCascade;
    }, [stage, indexes, preset]);
    const [cascade, setCascade] = useState<CascadeValue>(initialCascade);

    const form = useForm<StageFormValues>({
        resolver: zodResolver(stageFormSchema) as Resolver<StageFormValues>,
        defaultValues: {
            seasonId: stage?.seasonId ?? initialCascade.seasonId,
            name: stage?.name ?? "",
            type: stage?.type ?? "league",
            order: stage?.order ?? 1,
            // Editable starting point only — the admin must match the
            // competition's official rules before saving.
            scoringRules: stage?.scoringRules ?? {
                winPoints: 2,
                lossPoints: 1,
                forfeitPoints: 0,
                awardedWinPoints: 2,
                awardedLossPoints: 1,
            },
            tieBreakers: stage?.tieBreakers ?? [
                "league_points",
                "head_to_head",
                "score_diff",
                "scored",
                "name",
            ],
            linkedStageId: stage?.linkedStageId ?? null,
        },
    });
    const { control, handleSubmit, setValue, setError, clearErrors, formState } = form;
    const errors = formState.errors;
    const tieBreakers = useWatch({ control, name: "tieBreakers" });
    const [linkedPending, setLinkedPending] = useState(false);

    if (!dataset || !indexes) return null;

    const linkedOptions = dataset.stages
        .filter((item) => item.id !== stage?.id)
        .map((item) => {
            const season = indexes.seasonOfStage.get(item.id);
            const competition = season
                ? indexes.competitionOfSeason.get(season.id)
                : undefined;
            return {
                value: item.id,
                label: [competition?.name, season?.label, item.name]
                    .filter(Boolean)
                    .join(" — "),
            };
        });

    async function onSubmit(values: StageFormValues) {
        if (linkedPending) {
            setError("linkedStageId", {
                message: pendingSelectionMessage("المرحلة المرتبطة"),
            });
            return;
        }
        const entity: Stage = {
            id: stage?.id ?? newAdminId("stage"),
            seasonId: values.seasonId,
            name: values.name.trim(),
            type: values.type,
            order: values.order ?? 1,
            scoringRules: {
                winPoints: values.scoringRules.winPoints ?? 0,
                lossPoints: values.scoringRules.lossPoints ?? 0,
                forfeitPoints: values.scoringRules.forfeitPoints ?? 0,
                awardedWinPoints: values.scoringRules.awardedWinPoints ?? 0,
                awardedLossPoints: values.scoringRules.awardedLossPoints ?? 0,
            },
            tieBreakers: values.tieBreakers,
            linkedStageId: values.linkedStageId,
        };
        if (!(await upsert("stages", entity, entity.name))) return;
        toast(
            stage
                ? `اتحفظ تعديل مرحلة «${entity.name}» ${savedWhere(mode)}.`
                : `اتضافت مرحلة «${entity.name}» ${savedWhere(mode)}. أضف لها مجموعة من تبويب المجموعات.`,
        );
        onClose();
    }

    return (
        <Modal
            title={stage ? "تعديل مرحلة" : "إضافة مرحلة"}
            onClose={onClose}
            wide
        >
            <form
                onSubmit={handleSubmit(onSubmit)}
                className="flex flex-col gap-5"
                noValidate
            >
                <CascadeFields
                    dataset={dataset}
                    value={cascade}
                    depth="season"
                    errors={{ seasonId: errors.seasonId?.message }}
                    onChange={(next) => {
                        setCascade(next);
                        setValue("seasonId", next.seasonId);
                    }}
                />
                <div className="grid gap-4 sm:grid-cols-3">
                    <Controller
                        control={control}
                        name="name"
                        render={({ field }) => (
                            <TextInput
                                label="اسم المرحلة"
                                value={field.value}
                                error={errors.name?.message}
                                onChange={field.onChange}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="type"
                        render={({ field }) => (
                            <SelectField
                                label="نوع المرحلة"
                                value={field.value}
                                error={errors.type?.message}
                                options={STAGE_TYPES.map((type) => ({
                                    value: type,
                                    label: stageTypeLabels[type],
                                }))}
                                onChange={(value) =>
                                    field.onChange(value as StageType)
                                }
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="order"
                        render={({ field }) => (
                            <NumberInput
                                label="ترتيب المرحلة في الموسم"
                                value={field.value}
                                min={1}
                                error={errors.order?.message}
                                onChange={field.onChange}
                            />
                        )}
                    />
                </div>

                <fieldset className="rounded-card border border-white/10 bg-navy-900/50 p-4">
                    <legend className="px-2 font-bold">
                        نقاط الترتيب حسب لائحة البطولة
                    </legend>
                    <p className="mb-3 text-sm text-ink-soft">
                        القيم دي هي اللي بيتحسب بيها جدول الترتيب — طابقها مع
                        لائحة البطولة الرسمية قبل الحفظ.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-3">
                        {SCORING_FIELDS.map(({ key, label }) => (
                            <Controller
                                key={key}
                                control={control}
                                name={`scoringRules.${key}`}
                                render={({ field }) => (
                                    <NumberInput
                                        label={label}
                                        value={field.value}
                                        min={0}
                                        error={
                                            errors.scoringRules?.[key]?.message
                                        }
                                        onChange={field.onChange}
                                    />
                                )}
                            />
                        ))}
                    </div>
                </fieldset>

                <fieldset className="rounded-card border border-white/10 bg-navy-900/50 p-4">
                    <legend className="px-2 font-bold">
                        معايير كسر التعادل في الترتيب
                    </legend>
                    <p className="mb-3 text-sm text-ink-soft">
                        اختر المعايير المستخدمة؛ أولويتها هي ترتيبها في القائمة
                        دي من الأعلى للأقل.
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                        {TIE_BREAKERS.map((breaker) => (
                            <label
                                key={breaker}
                                className="flex min-h-11 items-center gap-3 rounded-chip bg-white/5 px-3 text-ink-soft"
                            >
                                <input
                                    type="checkbox"
                                    checked={tieBreakers.includes(breaker)}
                                    onChange={(event) => {
                                        const next = event.target.checked
                                            ? TIE_BREAKERS.filter(
                                                  (item) =>
                                                      item === breaker ||
                                                      tieBreakers.includes(item),
                                              )
                                            : tieBreakers.filter(
                                                  (item) => item !== breaker,
                                              );
                                        setValue("tieBreakers", [...next]);
                                    }}
                                    className="size-5 shrink-0 accent-[#f26a1b]"
                                />
                                {tieBreakerLabels[breaker]}
                            </label>
                        ))}
                    </div>
                    {errors.tieBreakers?.message ? (
                        <p role="alert" className="mt-2 text-sm text-status-live">
                            {errors.tieBreakers.message}
                        </p>
                    ) : null}
                </fieldset>

                <Controller
                    control={control}
                    name="linkedStageId"
                    render={({ field }) => (
                        <SearchableSelect
                            label="المرحلة المرتبطة (دوري المرتبط)"
                            value={field.value ?? ""}
                            emptyLabel="بدون ارتباط"
                            placeholder="ابحث عن مرحلة..."
                            hint="لما تكون نقاط مرحلتين بتتجمع على مستوى النادي (مثل الكبار + تحت 16)."
                            error={errors.linkedStageId?.message}
                            options={linkedOptions}
                            onPendingChange={(pending) => {
                                setLinkedPending(pending);
                                if (!pending) clearErrors("linkedStageId");
                            }}
                            onChange={(value) => field.onChange(value || null)}
                        />
                    )}
                />

                <FormActions
                    submitLabel={stage ? "حفظ التعديل" : "إضافة المرحلة"}
                    onClose={onClose}
                />
            </form>
        </Modal>
    );
}

// ---------------------------------------------------------------------------
// Group
// ---------------------------------------------------------------------------

type GroupFormValues = {
    stageId: string;
    name: string;
    order: number | null;
    zones: {
        kind: StandingZoneKind;
        fromRank: number | null;
        toRank: number | null;
        label: string;
    }[];
    isProvisional: boolean;
    notes: string[];
};

export function GroupForm({
    group,
    preset,
    onClose,
}: {
    group: Group | null;
    preset?: CascadeValue;
    onClose: () => void;
}) {
    const { dataset, indexes, mode, upsert, toast } = useAdmin();

    const initialCascade = useMemo<CascadeValue>(() => {
        if (group && indexes) {
            const stage = indexes.stageOfGroup.get(group.id);
            const season = stage
                ? indexes.seasonOfStage.get(stage.id)
                : undefined;
            const competition = indexes.competitionOfGroup.get(group.id);
            return {
                competitionId: competition?.id ?? "",
                seasonId: season?.id ?? "",
                stageId: group.stageId,
                groupId: "",
            };
        }
        return preset ?? emptyCascade;
    }, [group, indexes, preset]);
    const [cascade, setCascade] = useState<CascadeValue>(initialCascade);

    const form = useForm<GroupFormValues>({
        resolver: zodResolver(groupFormSchema) as Resolver<GroupFormValues>,
        defaultValues: {
            stageId: group?.stageId ?? initialCascade.stageId,
            name: group?.name ?? "",
            order: group?.order ?? 1,
            zones: (group?.zones ?? []).map((zone) => ({
                kind: zone.kind,
                fromRank: zone.fromRank,
                toRank: zone.toRank,
                label: zone.label ?? "",
            })),
            isProvisional: group?.isProvisional ?? false,
            notes: group?.notes ?? [],
        },
    });
    const { control, handleSubmit, setValue, formState } = form;
    const errors = formState.errors;
    const zonesArray = useFieldArray({ control, name: "zones" });

    if (!dataset) return null;

    async function onSubmit(values: GroupFormValues) {
        const entity: Group = {
            id: group?.id ?? newAdminId("group"),
            stageId: values.stageId,
            name: values.name.trim(),
            order: values.order ?? 1,
            zones: values.zones.map((zone) => ({
                kind: zone.kind,
                fromRank: zone.fromRank ?? 1,
                toRank: zone.toRank ?? zone.fromRank ?? 1,
                label: textOrNull(zone.label),
            })),
            isProvisional: values.isProvisional,
            notes: values.notes
                .map((note) => note.trim())
                .filter((note) => note.length > 0),
        };
        if (!(await upsert("groups", entity, entity.name))) return;
        toast(
            group
                ? `اتحفظ تعديل مجموعة «${entity.name}» ${savedWhere(mode)}.`
                : `اتضافت مجموعة «${entity.name}» ${savedWhere(mode)}. أضف فرقها من تبويب المشاركات.`,
        );
        onClose();
    }

    return (
        <Modal
            title={group ? "تعديل مجموعة" : "إضافة مجموعة"}
            onClose={onClose}
            wide
        >
            <form
                onSubmit={handleSubmit(onSubmit)}
                className="flex flex-col gap-5"
                noValidate
            >
                <CascadeFields
                    dataset={dataset}
                    value={cascade}
                    depth="stage"
                    errors={{ stageId: errors.stageId?.message }}
                    onChange={(next) => {
                        setCascade(next);
                        setValue("stageId", next.stageId);
                    }}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                    <Controller
                        control={control}
                        name="name"
                        render={({ field }) => (
                            <TextInput
                                label="اسم المجموعة"
                                value={field.value}
                                error={errors.name?.message}
                                onChange={field.onChange}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="order"
                        render={({ field }) => (
                            <NumberInput
                                label="ترتيب المجموعة في المرحلة"
                                value={field.value}
                                min={1}
                                error={errors.order?.message}
                                onChange={field.onChange}
                            />
                        )}
                    />
                </div>

                <fieldset className="rounded-card border border-white/10 bg-navy-900/50 p-4">
                    <legend className="px-2 font-bold">
                        مناطق الترتيب المميزة (صعود / هبوط / بلاي أوف)
                    </legend>
                    {zonesArray.fields.length === 0 ? (
                        <p className="text-sm text-ink-soft">
                            مفيش مناطق مميزة في جدول المجموعة دي.
                        </p>
                    ) : (
                        <div className="flex flex-col gap-4">
                            {zonesArray.fields.map((zoneField, index) => (
                                <div
                                    key={zoneField.id}
                                    className="grid gap-3 rounded-chip bg-white/5 p-3 sm:grid-cols-[1fr_7rem_7rem_1fr_auto]"
                                >
                                    <Controller
                                        control={control}
                                        name={`zones.${index}.kind`}
                                        render={({ field }) => (
                                            <SelectField
                                                label="النوع"
                                                value={field.value}
                                                options={STANDING_ZONE_KINDS.map(
                                                    (kind) => ({
                                                        value: kind,
                                                        label: standingZoneLabels[
                                                            kind
                                                        ],
                                                    }),
                                                )}
                                                onChange={(value) =>
                                                    field.onChange(
                                                        value as StandingZoneKind,
                                                    )
                                                }
                                            />
                                        )}
                                    />
                                    <Controller
                                        control={control}
                                        name={`zones.${index}.fromRank`}
                                        render={({ field }) => (
                                            <NumberInput
                                                label="من مركز"
                                                value={field.value}
                                                min={1}
                                                error={
                                                    errors.zones?.[index]
                                                        ?.fromRank?.message
                                                }
                                                onChange={field.onChange}
                                            />
                                        )}
                                    />
                                    <Controller
                                        control={control}
                                        name={`zones.${index}.toRank`}
                                        render={({ field }) => (
                                            <NumberInput
                                                label="إلى مركز"
                                                value={field.value}
                                                min={1}
                                                error={
                                                    errors.zones?.[index]
                                                        ?.toRank?.message
                                                }
                                                onChange={field.onChange}
                                            />
                                        )}
                                    />
                                    <Controller
                                        control={control}
                                        name={`zones.${index}.label`}
                                        render={({ field }) => (
                                            <TextInput
                                                label="اسم معروض (اختياري)"
                                                value={field.value}
                                                onChange={field.onChange}
                                            />
                                        )}
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            zonesArray.remove(index)
                                        }
                                        className="inline-flex min-h-11 items-center self-end rounded-chip px-3 font-medium text-status-live hover:bg-status-live-surface"
                                    >
                                        حذف المنطقة
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                    <Button
                        variant="secondary"
                        className="mt-4"
                        onClick={() =>
                            zonesArray.append({
                                kind: "promotion",
                                fromRank: 1,
                                toRank: 2,
                                label: "",
                            })
                        }
                    >
                        إضافة منطقة
                    </Button>
                </fieldset>

                <Controller
                    control={control}
                    name="isProvisional"
                    render={({ field }) => (
                        <label className="flex min-h-11 items-center gap-3 text-ink-soft">
                            <input
                                type="checkbox"
                                checked={field.value}
                                onChange={(event) =>
                                    field.onChange(event.target.checked)
                                }
                                className="size-5 accent-[#f26a1b]"
                            />
                            الجدول مؤقت (فيه مباريات مؤجلة أو استئناف أو جولة
                            ناقصة)
                        </label>
                    )}
                />

                <Controller
                    control={control}
                    name="notes"
                    render={({ field }) => (
                        <Field
                            label="ملحوظات تحت الجدول (كل ملحوظة في سطر)"
                            error={errors.notes?.message}
                        >
                            <textarea
                                rows={3}
                                value={field.value.join("\n")}
                                onChange={(event) =>
                                    field.onChange(
                                        event.target.value.split("\n"),
                                    )
                                }
                                className={inputClasses}
                            />
                        </Field>
                    )}
                />

                <FormActions
                    submitLabel={group ? "حفظ التعديل" : "إضافة المجموعة"}
                    onClose={onClose}
                />
            </form>
        </Modal>
    );
}

// ---------------------------------------------------------------------------
// Participation
// ---------------------------------------------------------------------------

type ParticipationFormValues = { groupId: string; teamId: string };

export function ParticipationForm({
    preset,
    onClose,
}: {
    preset?: CascadeValue;
    onClose: () => void;
}) {
    const { dataset, indexes, mode, upsert, toast } = useAdmin();
    const [cascade, setCascade] = useState<CascadeValue>(
        preset ?? emptyCascade,
    );

    const form = useForm<ParticipationFormValues>({
        resolver: zodResolver(
            participationFormSchema,
        ) as Resolver<ParticipationFormValues>,
        defaultValues: { groupId: preset?.groupId ?? "", teamId: "" },
    });
    const { control, handleSubmit, setValue, setError, clearErrors, formState } = form;
    const errors = formState.errors;
    const [teamPending, setTeamPending] = useState(false);

    if (!dataset || !indexes) return null;

    const teamOptions = dataset.teams.map((team) => {
        const club = team.clubId ? indexes.clubs.get(team.clubId) : undefined;
        return {
            value: team.id,
            label: club ? `${team.name} — ${club.name}` : team.name,
        };
    });

    async function onSubmit(values: ParticipationFormValues) {
        if (!dataset || !indexes) return;
        if (teamPending) {
            setError("teamId", { message: pendingSelectionMessage("الفريق") });
            return;
        }
        const duplicate = dataset.participations.some(
            (participation) =>
                participation.groupId === values.groupId &&
                participation.teamId === values.teamId,
        );
        if (duplicate) {
            setError("teamId", {
                message: "الفريق ده مشارك أصلًا في المجموعة دي.",
            });
            return;
        }
        const teamName =
            indexes.teams.get(values.teamId)?.name ?? "فريق";
        if (!(await upsert(
            "participations",
            {
                id: newAdminId("participation"),
                groupId: values.groupId,
                teamId: values.teamId,
            },
            `${teamName} في ${groupContextLabel(indexes, values.groupId)}`,
            (info) => {
                if (info.field === "teamId")
                    setError("teamId", { message: info.message });
            },
        ))) return;
        toast(`اتضافت مشاركة «${teamName}» في المجموعة ${savedWhere(mode)}.`);
        onClose();
    }

    return (
        <Modal title="إضافة مشاركة فريق" onClose={onClose} wide>
            <form
                onSubmit={handleSubmit(onSubmit)}
                className="flex flex-col gap-5"
                noValidate
            >
                <CascadeFields
                    dataset={dataset}
                    value={cascade}
                    depth="group"
                    errors={{ groupId: errors.groupId?.message }}
                    onChange={(next) => {
                        setCascade(next);
                        setValue("groupId", next.groupId);
                    }}
                />
                <Controller
                    control={control}
                    name="teamId"
                    render={({ field }) => (
                        <SearchableSelect
                            label="الفريق"
                            value={field.value}
                            placeholder="ابحث باسم الفريق أو النادي..."
                            error={errors.teamId?.message}
                            hint="لو الفريق مش موجود، أضفه الأول من شاشة الأندية والفرق."
                            options={teamOptions}
                            onPendingChange={(pending) => {
                                setTeamPending(pending);
                                if (!pending) clearErrors("teamId");
                            }}
                            onChange={field.onChange}
                        />
                    )}
                />
                <FormActions submitLabel="إضافة المشاركة" onClose={onClose} />
            </form>
        </Modal>
    );
}
