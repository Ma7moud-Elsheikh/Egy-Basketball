"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useRef, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { TeamLogo } from "@/components/ui/team-logo";
import { clubFormSchema, teamFormSchema } from "@/lib/admin/schemas";
import { tabCount } from "@/lib/admin/counts-sync";
import { formatNumber } from "@/lib/format";
import type { Club, Team } from "@/types";
import { savedWhere, useAdmin } from "./admin-provider";
import { useAdminList } from "./use-admin-list";
import { deriveSlug, matchesSearch, newAdminId, textOrNull } from "./helpers";
import { ImageUploadField } from "./image-upload";
import {
    DeleteAction,
    Field,
    ListCard,
    Modal,
    PageHeader,
    Pagination,
    RowActions,
    SearchInput,
    SearchableSelect,
    SelectField,
    inputClasses,
    paginate,
} from "./ui";

// Clubs screen: two tabs — clubs and their teams (a team is linked to a
// club and a squad/category label).

const PER_PAGE = 20;

export function ClubsScreen() {
    const { dataset, indexes, mode, counts } = useAdmin();
    const serverList = mode === "database";
    const [clubForm, setClubForm] = useState<Club | "new" | null>(null);
    const [teamForm, setTeamForm] = useState<Team | "new" | null>(null);
    const [clubQuery, setClubQuery] = useState("");
    const [teamQuery, setTeamQuery] = useState("");
    const [teamClubFilter, setTeamClubFilter] = useState("");
    const [clubPage, setClubPage] = useState(1);
    const [teamPage, setTeamPage] = useState(1);

    const teamCountByClub = useMemo(() => {
        const counts = new Map<string, number>();
        for (const team of dataset?.teams ?? []) {
            if (team.clubId) {
                counts.set(team.clubId, (counts.get(team.clubId) ?? 0) + 1);
            }
        }
        return counts;
    }, [dataset]);

    const filteredClubs = useMemo(() => {
        if (!dataset) return [];
        return dataset.clubs.filter((club) =>
            matchesSearch(
                `${club.name} ${club.nameEn ?? ""} ${club.city ?? ""} ${club.slug}`,
                clubQuery,
            ),
        );
    }, [dataset, clubQuery]);

    const filteredTeams = useMemo(() => {
        if (!dataset || !indexes) return [];
        return dataset.teams.filter((team) => {
            if (teamClubFilter && team.clubId !== teamClubFilter) return false;
            const club = team.clubId ? indexes.clubs.get(team.clubId) : undefined;
            return matchesSearch(
                `${team.name} ${team.nameEn ?? ""} ${team.squadLabel ?? ""} ${club?.name ?? ""}`,
                teamQuery,
            );
        });
    }, [dataset, indexes, teamQuery, teamClubFilter]);

    // Database mode: both tabs search/sort/paginate in Postgres
    // (Stage 4); local mode keeps the client filters above.
    const remoteClubs = useAdminList<Club>(
        "clubs",
        { q: clubQuery, page: clubPage, pageSize: PER_PAGE, sort: "name", dir: "asc" },
        serverList,
    );
    const remoteTeams = useAdminList<Team>(
        "teams",
        {
            q: teamQuery,
            page: teamPage,
            pageSize: PER_PAGE,
            sort: "name",
            dir: "asc",
            filters: teamClubFilter ? { clubId: teamClubFilter } : {},
        },
        serverList,
    );

    if (!dataset || !indexes) return null;

    const clubsPage = serverList
        ? {
              items: remoteClubs.items,
              page: clubPage,
              pageCount: remoteClubs.pageCount,
              total: remoteClubs.total,
          }
        : paginate(filteredClubs, clubPage, PER_PAGE);
    const teamsPage = serverList
        ? {
              items: remoteTeams.items,
              page: teamPage,
              pageCount: remoteTeams.pageCount,
              total: remoteTeams.total,
          }
        : paginate(filteredTeams, teamPage, PER_PAGE);
    const governorateName = (id: string | null) =>
        id ? (dataset.governorates.find((item) => item.id === id)?.name ?? null) : null;

    const tabs = [
        {
            id: "clubs",
            label: `الأندية (${formatNumber(tabCount(counts?.clubs, dataset.clubs.length))})`,
            content: (
                <div className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-center gap-3">
                        <SearchInput
                            busy={serverList && remoteClubs.loading}
                            label="بحث في الأندية"
                            placeholder="ابحث باسم النادي أو المدينة..."
                            value={clubQuery}
                            onChange={(value) => {
                                setClubQuery(value);
                                setClubPage(1);
                            }}
                            className="w-full max-w-xl flex-1"
                        />
                        <Button onClick={() => setClubForm("new")}>إضافة نادٍ</Button>
                    </div>
                    {serverList && remoteClubs.error ? (
                        <EmptyState title="تعذّر جلب الأندية" description={remoteClubs.error} />
                    ) : serverList && remoteClubs.loading && clubsPage.items.length === 0 ? (
                        <p className="py-10 text-center text-ink-soft" role="status">
                            جارٍ تحميل الأندية...
                        </p>
                    ) : clubsPage.items.length === 0 ? (
                        <EmptyState
                            title="مفيش أندية مطابقة"
                            description="جرّب كلمة بحث تانية أو أضف ناديًا جديدًا."
                            action={<Button onClick={() => setClubForm("new")}>إضافة نادٍ</Button>}
                        />
                    ) : (
                        <>
                            <ListCard>
                                <ul className="divide-y divide-white/5">
                                    {clubsPage.items.map((club) => (
                                        <li
                                            key={club.id}
                                            className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                                        >
                                            <TeamLogo team={club} className="size-11" />
                                            <div className="min-w-0 flex-1 basis-64">
                                                <p className="break-words font-bold">
                                                    {club.nameIsRecorded
                                                        ? club.name
                                                        : "نادي بدون اسم مسجل"}
                                                </p>
                                                <p className="mt-0.5 break-words text-sm text-ink-soft">
                                                    {[
                                                        governorateName(club.governorateId) ??
                                                            club.regionLabel ??
                                                            "المنطقة غير محددة",
                                                        club.city,
                                                        `${formatNumber(teamCountByClub.get(club.id) ?? 0)} فريق`,
                                                        `/${club.slug}`,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(" — ")}
                                                </p>
                                            </div>
                                            <RowActions onEdit={() => setClubForm(club)}>
                                                <DeleteAction
                                                    collection="clubs"
                                                    id={club.id}
                                                    label={club.name}
                                                    effect="النادي هيتشال من العرض المحلي. لو ليه فرق أو أخبار مرتبطة، الحذف هيتمنع لحد ما تعالج المرتبط بيه الأول."
                                                />
                                            </RowActions>
                                        </li>
                                    ))}
                                </ul>
                            </ListCard>
                            <Pagination
                                page={clubsPage.page}
                                pageCount={clubsPage.pageCount}
                                total={clubsPage.total}
                                onPage={setClubPage}
                            />
                        </>
                    )}
                </div>
            ),
        },
        {
            id: "teams",
            label: `الفرق (${formatNumber(tabCount(counts?.teams, dataset.teams.length))})`,
            content: (
                <div className="flex flex-col gap-4">
                    <div className="grid gap-3 lg:grid-cols-[1fr_20rem_auto] lg:items-end">
                        <SearchInput
                            busy={serverList && remoteTeams.loading}
                            label="بحث في الفرق"
                            placeholder="ابحث باسم الفريق أو النادي أو الفئة..."
                            value={teamQuery}
                            onChange={(value) => {
                                setTeamQuery(value);
                                setTeamPage(1);
                            }}
                        />
                        <SearchableSelect
                            label="فلترة بالنادي"
                            value={teamClubFilter}
                            emptyLabel="كل الأندية"
                            placeholder="ابحث عن نادٍ..."
                            options={dataset.clubs.map((club) => ({
                                value: club.id,
                                label: club.name,
                            }))}
                            onChange={(value) => {
                                setTeamClubFilter(value);
                                setTeamPage(1);
                            }}
                        />
                        <Button onClick={() => setTeamForm("new")}>إضافة فريق</Button>
                    </div>
                    {serverList && remoteTeams.error ? (
                        <EmptyState title="تعذّر جلب الفرق" description={remoteTeams.error} />
                    ) : serverList && remoteTeams.loading && teamsPage.items.length === 0 ? (
                        <p className="py-10 text-center text-ink-soft" role="status">
                            جارٍ تحميل الفرق...
                        </p>
                    ) : teamsPage.items.length === 0 ? (
                        <EmptyState
                            title="مفيش فرق مطابقة"
                            description="جرّب تغيير البحث أو فلتر النادي، أو أضف فريقًا جديدًا."
                            action={<Button onClick={() => setTeamForm("new")}>إضافة فريق</Button>}
                        />
                    ) : (
                        <>
                            <ListCard>
                                <ul className="divide-y divide-white/5">
                                    {teamsPage.items.map((team) => {
                                        const club = team.clubId
                                            ? indexes.clubs.get(team.clubId)
                                            : undefined;
                                        return (
                                            <li
                                                key={team.id}
                                                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                                            >
                                                <TeamLogo
                                                    team={{
                                                        logoUrl: team.logoUrl ?? club?.logoUrl,
                                                        name: team.name,
                                                    }}
                                                    className="size-11"
                                                />
                                                <div className="min-w-0 flex-1 basis-64">
                                                    <p className="break-words font-bold">
                                                        {team.name}
                                                    </p>
                                                    <p className="mt-0.5 break-words text-sm text-ink-soft">
                                                        {[
                                                            club?.name ?? "بدون نادٍ",
                                                            team.squadLabel,
                                                            team.country,
                                                            `/${team.slug}`,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(" — ")}
                                                    </p>
                                                </div>
                                                <RowActions onEdit={() => setTeamForm(team)}>
                                                    <DeleteAction
                                                        collection="teams"
                                                        id={team.id}
                                                        label={team.name}
                                                        effect="الفريق هيتشال من العرض المحلي. لو مشارك في مجموعات أو ليه مباريات، الحذف هيتمنع لحد ما تحذف المرتبط بيه الأول."
                                                    />
                                                </RowActions>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </ListCard>
                            <Pagination
                                page={teamsPage.page}
                                pageCount={teamsPage.pageCount}
                                total={teamsPage.total}
                                onPage={setTeamPage}
                            />
                        </>
                    )}
                </div>
            ),
        },
    ];

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="الأندية والفرق"
                description="إدارة الأندية وفرقها. كل فريق مربوط بناديه وفئته (الفريق الأول، تحت 16، وهكذا)."
            />
            <Tabs tabs={tabs} label="أقسام الأندية والفرق" />
            {clubForm !== null ? (
                <ClubForm
                    club={clubForm === "new" ? null : clubForm}
                    onClose={() => setClubForm(null)}
                />
            ) : null}
            {teamForm !== null ? (
                <TeamForm
                    team={teamForm === "new" ? null : teamForm}
                    onClose={() => setTeamForm(null)}
                />
            ) : null}
        </div>
    );
}

function FormActions({ submitLabel, onClose }: { submitLabel: string; onClose: () => void }) {
    return (
        <div className="flex flex-wrap gap-3 border-t border-white/10 pt-5">
            <Button type="submit">{submitLabel}</Button>
            <Button variant="secondary" onClick={onClose}>
                إلغاء
            </Button>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Club form
// ---------------------------------------------------------------------------

type ClubFormValues = {
    name: string;
    slug: string;
    nameEn: string;
    governorateId: string | null;
    city: string;
    regionLabel: string;
    declaredTeamCount: number | null;
    description: string;
    logoUrl: string;
};

function ClubForm({ club, onClose }: { club: Club | null; onClose: () => void }) {
    const { dataset, mode, upsert, toast } = useAdmin();
    const slugTouched = useRef(Boolean(club));

    const form = useForm<ClubFormValues>({
        resolver: zodResolver(clubFormSchema) as Resolver<ClubFormValues>,
        defaultValues: {
            name: club?.name ?? "",
            slug: club?.slug ?? "",
            nameEn: club?.nameEn ?? "",
            governorateId: club?.governorateId ?? null,
            city: club?.city ?? "",
            regionLabel: club?.regionLabel ?? "",
            declaredTeamCount: club?.declaredTeamCount ?? null,
            description: club?.description ?? "",
            logoUrl: club?.logoUrl ?? "",
        },
    });
    const { control, handleSubmit, setValue, getValues, setError, formState } = form;
    const errors = formState.errors;

    if (!dataset) return null;

    async function onSubmit(values: ClubFormValues) {
        const entity: Club = {
            id: club?.id ?? newAdminId("club"),
            slug: values.slug.trim(),
            name: values.name.trim(),
            nameIsRecorded: true,
            regionLabel: textOrNull(values.regionLabel),
            declaredTeamCount: values.declaredTeamCount,
            nameEn: textOrNull(values.nameEn),
            governorateId: values.governorateId,
            city: textOrNull(values.city),
            description: textOrNull(values.description),
            logoUrl: textOrNull(values.logoUrl),
        };
        if (
            !(await upsert("clubs", entity, entity.name, (info) => {
                    if (info.field === "slug")
                        setError("slug", { message: info.message });
                }))
        )
            return;
        toast(
            club
                ? `اتحفظ تعديل نادي «${entity.name}» ${savedWhere(mode)}.`
                : `اتضاف نادي «${entity.name}» ${savedWhere(mode)}.`,
        );
        onClose();
    }

    const textField = (
        name: "name" | "slug" | "nameEn" | "city" | "regionLabel" | "logoUrl",
        label: string,
        options?: { dir?: "ltr"; type?: string; hint?: string },
    ) => (
        <Controller
            control={control}
            name={name}
            render={({ field }) => (
                <Field label={label} error={errors[name]?.message} hint={options?.hint}>
                    <input
                        type={options?.type ?? "text"}
                        dir={options?.dir}
                        value={field.value}
                        onChange={(event) => {
                            field.onChange(event.target.value);
                            if (name === "slug") slugTouched.current = true;
                            if (!slugTouched.current && name === "name") {
                                setValue(
                                    "slug",
                                    deriveSlug(event.target.value, getValues("nameEn")),
                                );
                            }
                            if (!slugTouched.current && name === "nameEn") {
                                setValue(
                                    "slug",
                                    deriveSlug(getValues("name"), event.target.value),
                                );
                            }
                        }}
                        className={`${inputClasses} ${options?.dir === "ltr" ? "text-start" : ""}`}
                    />
                </Field>
            )}
        />
    );

    return (
        <Modal title={club ? "تعديل نادٍ" : "إضافة نادٍ"} onClose={onClose} wide>
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                    {textField("name", "اسم النادي")}
                    {textField("slug", "الرابط المختصر (slug)", {
                        dir: "ltr",
                        hint: "حروف إنجليزية صغيرة وأرقام وشرطات فقط. بيتولد من الاسم بالإنجليزية لو موجود؛ لو الاسم عربي بس، اكتبه هنا بالإنجليزية.",
                    })}
                    {textField("nameEn", "الاسم بالإنجليزية (اختياري)", {
                        dir: "ltr",
                    })}
                    <Controller
                        control={control}
                        name="governorateId"
                        render={({ field }) => (
                            <SelectField
                                label="المحافظة"
                                value={field.value ?? ""}
                                placeholder="بدون محافظة محددة"
                                error={errors.governorateId?.message}
                                options={dataset.governorates.map((governorate) => ({
                                    value: governorate.id,
                                    label: governorate.name,
                                }))}
                                onChange={(value) => field.onChange(value || null)}
                            />
                        )}
                    />
                    {textField("city", "المدينة (اختياري)")}
                    {textField("regionLabel", "المنطقة كما هي معروفة (اختياري)")}
                    <Controller
                        control={control}
                        name="declaredTeamCount"
                        render={({ field }) => (
                            <Field
                                label="عدد الفرق المعلن (اختياري)"
                                error={errors.declaredTeamCount?.message}
                                hint="العدد المكتوب في مصدر البيانات، لو موجود."
                            >
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    value={field.value ?? ""}
                                    onChange={(event) =>
                                        field.onChange(
                                            event.target.value.trim() === ""
                                                ? null
                                                : Number(event.target.value),
                                        )
                                    }
                                    className={`${inputClasses} font-score tabular-nums`}
                                />
                            </Field>
                        )}
                    />
                    <Controller
                        control={control}
                        name="logoUrl"
                        render={({ field }) => (
                            <ImageUploadField
                                label="شعار (لوجو) — ارفع من جهازك أو رابط"
                                value={field.value}
                                onChange={field.onChange}
                                error={errors.logoUrl?.message}
                            />
                        )}
                    />
                </div>
                <Controller
                    control={control}
                    name="description"
                    render={({ field }) => (
                        <Field label="نبذة عن النادي (اختياري)" error={errors.description?.message}>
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
                    submitLabel={club ? "حفظ التعديل" : "إضافة النادي"}
                    onClose={onClose}
                />
            </form>
        </Modal>
    );
}

// ---------------------------------------------------------------------------
// Team form
// ---------------------------------------------------------------------------

type TeamFormValues = {
    name: string;
    slug: string;
    nameEn: string;
    shortName: string;
    clubId: string | null;
    country: string;
    squadLabel: string;
    logoUrl: string;
};

function TeamForm({ team, onClose }: { team: Team | null; onClose: () => void }) {
    const { dataset, mode, upsert, toast } = useAdmin();
    const slugTouched = useRef(Boolean(team));
    // Typed-but-unpicked club name: submitting would silently save the
    // old/empty club, so the form refuses until it is resolved.
    const [clubPending, setClubPending] = useState(false);
    // Picker resolution tracked explicitly, not inferred from clubId:
    // a new team starts "undecided" and only an actual pick moves it to
    // "selected"/"explicit-none". A DOM/automation fill that never
    // reaches React state therefore stays undecided and is refused
    // here AND on the server (2027-01-01 round 3 silent unlink).
    const [clubChoice, setClubChoice] = useState<
        "selected" | "explicit-none" | "pending" | "undecided"
    >(team?.clubId ? "selected" : "undecided");
    const [clubTypedText, setClubTypedText] = useState("");

    const form = useForm<TeamFormValues>({
        resolver: zodResolver(teamFormSchema) as Resolver<TeamFormValues>,
        defaultValues: {
            name: team?.name ?? "",
            slug: team?.slug ?? "",
            nameEn: team?.nameEn ?? "",
            shortName: team?.shortName ?? "",
            clubId: team?.clubId ?? null,
            country: team?.country ?? "",
            squadLabel: team?.squadLabel ?? "",
            logoUrl: team?.logoUrl ?? "",
        },
    });
    const { control, handleSubmit, setValue, getValues, setError, clearErrors, formState } =
        form;
    const errors = formState.errors;

    if (!dataset) return null;

    async function onSubmit(values: TeamFormValues) {
        if (clubPending || clubChoice === "pending" || clubChoice === "undecided") {
            setError("clubId", {
                message:
                    "اختر النادي من الاقتراحات أو اختر «بدون نادٍ» صراحة قبل الحفظ.",
            });
            return;
        }
        const entity: Team = {
            id: team?.id ?? newAdminId("team"),
            slug: values.slug.trim(),
            name: values.name.trim(),
            nameEn: textOrNull(values.nameEn),
            shortName: textOrNull(values.shortName),
            clubId: values.clubId,
            country: textOrNull(values.country),
            squadLabel: textOrNull(values.squadLabel),
            logoUrl: textOrNull(values.logoUrl),
        };
        if (
            !(await upsert(
                "teams",
                entity,
                entity.name,
                (info) => {
                    if (info.field === "slug")
                        setError("slug", { message: info.message });
                    if (info.field === "clubId")
                        setError("clubId", { message: info.message });
                },
                {
                    clubId: {
                        state: clubChoice,
                        typedText: clubTypedText || undefined,
                    },
                },
            ))
        )
            return;
        toast(
            team
                ? `اتحفظ تعديل فريق «${entity.name}» ${savedWhere(mode)}.`
                : `اتضاف فريق «${entity.name}» ${savedWhere(mode)}. اربطه بمجموعة من تبويب المشاركات في البطولات.`,
        );
        onClose();
    }

    const textField = (
        name: "name" | "slug" | "nameEn" | "shortName" | "country" | "squadLabel" | "logoUrl",
        label: string,
        options?: { dir?: "ltr"; type?: string; hint?: string },
    ) => (
        <Controller
            control={control}
            name={name}
            render={({ field }) => (
                <Field label={label} error={errors[name]?.message} hint={options?.hint}>
                    <input
                        type={options?.type ?? "text"}
                        dir={options?.dir}
                        value={field.value}
                        onChange={(event) => {
                            field.onChange(event.target.value);
                            if (name === "slug") slugTouched.current = true;
                            if (!slugTouched.current && name === "name") {
                                setValue(
                                    "slug",
                                    deriveSlug(event.target.value, getValues("nameEn")),
                                );
                            }
                            if (!slugTouched.current && name === "nameEn") {
                                setValue(
                                    "slug",
                                    deriveSlug(getValues("name"), event.target.value),
                                );
                            }
                        }}
                        className={`${inputClasses} ${options?.dir === "ltr" ? "text-start" : ""}`}
                    />
                </Field>
            )}
        />
    );

    return (
        <Modal title={team ? "تعديل فريق" : "إضافة فريق"} onClose={onClose} wide>
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                    {textField("name", "اسم الفريق")}
                    {textField("slug", "الرابط المختصر (slug)", {
                        dir: "ltr",
                        hint: "حروف إنجليزية صغيرة وأرقام وشرطات فقط. بيتولد من الاسم بالإنجليزية لو موجود؛ لو الاسم عربي بس، اكتبه هنا بالإنجليزية.",
                    })}
                    <Controller
                        control={control}
                        name="clubId"
                        render={({ field }) => (
                            <SearchableSelect
                                label="النادي"
                                value={field.value ?? ""}
                                emptyLabel="بدون نادٍ (فريق أجنبي أو مستقل)"
                                placeholder="ابحث باسم النادي..."
                                error={errors.clubId?.message}
                                options={dataset.clubs.map((club) => ({
                                    value: club.id,
                                    label: club.name,
                                }))}
                                onPendingChange={(pending) => {
                                    setClubPending(pending);
                                    if (pending) setClubChoice("pending");
                                    if (!pending) clearErrors("clubId");
                                }}
                                onQueryChange={(query) =>
                                    setClubTypedText(query ?? "")
                                }
                                onChange={(value) => {
                                    field.onChange(value || null);
                                    setClubChoice(value ? "selected" : "explicit-none");
                                    setClubTypedText("");
                                    clearErrors("clubId");
                                }}
                            />
                        )}
                    />
                    {textField("squadLabel", "الفئة / التشكيلة", {
                        hint: "مثل: الفريق الأول، تحت 16، فريق ب.",
                    })}
                    {textField("shortName", "الاسم المختصر (اختياري)")}
                    {textField("nameEn", "الاسم بالإنجليزية (اختياري)", {
                        dir: "ltr",
                    })}
                    {textField("country", "الدولة (للفرق الأجنبية فقط)")}
                    <Controller
                        control={control}
                        name="logoUrl"
                        render={({ field }) => (
                            <ImageUploadField
                                label="شعار (لوجو) — ارفع من جهازك أو رابط"
                                value={field.value}
                                onChange={field.onChange}
                                error={errors.logoUrl?.message}
                            />
                        )}
                    />
                </div>
                <FormActions
                    submitLabel={team ? "حفظ التعديل" : "إضافة الفريق"}
                    onClose={onClose}
                />
            </form>
        </Modal>
    );
}
