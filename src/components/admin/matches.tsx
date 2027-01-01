"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import {
    Controller,
    useForm,
    useWatch,
    type Resolver,
} from "react-hook-form";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { TeamLogo } from "@/components/ui/team-logo";
import { matchFormSchema } from "@/lib/admin/schemas";
import { formatNumber, formatShortDate, formatMatchTime } from "@/lib/format";
import { matchStatusLabels } from "@/lib/labels";
import { computeStandings } from "@/lib/standings";
import {
    MATCH_STATUSES,
    type Match,
    type MatchStatus,
    type StandingView,
} from "@/types";
import { savedWhere, useAdmin } from "./admin-provider";
import { useAdminList } from "./use-admin-list";
import {
    fromDateTimeLocal,
    groupContextLabel,
    groupsOfStage,
    matchLabel,
    matchesSearch,
    newMatchId,
    nowDateTimeLocal,
    seasonsOfCompetition,
    stagesOfSeason,
    teamName,
    teamsOfGroup,
    textOrNull,
    toDateTimeLocal,
} from "./helpers";
import {
    DeleteAction,
    Field,
    ListCard,
    Modal,
    PageHeader,
    Pagination,
    RowActions,
    SearchInput,
    SelectField,
    inputClasses,
    paginate,
    type SelectOption,
} from "./ui";

// Matches screen: searchable/filterable/paginated list plus an add/edit
// form (competition -> season -> stage -> group -> group teams) with a
// live before/after standings preview while editing a result.

const PER_PAGE = 20;

const SCORE_STATUSES: readonly MatchStatus[] = [
    "live",
    "finished",
    "forfeit",
    "awarded",
    "appeal_pending",
];

type MatchFormValues = {
    competitionId: string;
    seasonId: string;
    stageId: string;
    groupId: string;
    homeTeamId: string;
    awayTeamId: string;
    round: number | null;
    startsAt: string;
    startsAtIsDateOnly: boolean;
    status: MatchStatus;
    homeScore: number | null;
    awayScore: number | null;
    period: number | null;
    postponedTo: string | null;
    forfeitedByTeamId: string | null;
    statusNote: string;
    venueName: string;
    sourceName: string;
    sourceUrl: string;
};

function numberOrNull(value: string): number | null {
    if (value.trim() === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

export function MatchesScreen() {
    const { dataset, indexes, mode } = useAdmin();
    const serverList = mode === "database";
    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [competitionFilter, setCompetitionFilter] = useState("");
    const [page, setPage] = useState(1);
    const [editing, setEditing] = useState<Match | "new" | null>(null);

    const filtered = useMemo(() => {
        if (!dataset || !indexes) return [];
        return dataset.matches
            .filter((match) => {
                if (statusFilter && match.status !== statusFilter) return false;
                if (competitionFilter) {
                    const competition = indexes.competitionOfGroup.get(match.groupId);
                    if (competition?.id !== competitionFilter) return false;
                }
                if (query) {
                    const haystack = `${matchLabel(indexes, match)} ${groupContextLabel(indexes, match.groupId)}`;
                    if (!matchesSearch(haystack, query)) return false;
                }
                return true;
            })
            .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    }, [dataset, indexes, query, statusFilter, competitionFilter]);

    // Database mode: search/filter/sort/pagination in Postgres
    // (Stage 4); local mode keeps the client filter above.
    const remote = useAdminList<Match>(
        "matches",
        {
            q: query,
            page,
            pageSize: PER_PAGE,
            sort: "startsAt",
            dir: "desc",
            filters: {
                ...(statusFilter ? { status: statusFilter } : {}),
                ...(competitionFilter ? { competitionId: competitionFilter } : {}),
            },
        },
        serverList,
    );

    if (!dataset || !indexes) return null;

    const pageData = serverList
        ? { items: remote.items, page, pageCount: remote.pageCount, total: remote.total }
        : paginate(filtered, page, PER_PAGE);
    const competitionOptions: SelectOption[] = dataset.competitions.map(
        (competition) => ({ value: competition.id, label: competition.name }),
    );

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="المباريات"
                description="ابحث وفلتر وعدّل نتائج ومواعيد المباريات. أي تعديل بيظهر أثره على جدول المجموعة قبل الحفظ."
                action={
                    <Button onClick={() => setEditing("new")}>
                        إضافة مباراة
                    </Button>
                }
            />

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_14rem_18rem]">
                <SearchInput
                    busy={serverList && remote.loading}
                    label="بحث في المباريات"
                    placeholder="ابحث باسم فريق أو بطولة..."
                    value={query}
                    onChange={(value) => {
                        setQuery(value);
                        setPage(1);
                    }}
                />
                <SelectField
                    label="الحالة"
                    value={statusFilter}
                    placeholder="كل الحالات"
                    options={MATCH_STATUSES.map((status) => ({
                        value: status,
                        label: matchStatusLabels[status],
                    }))}
                    onChange={(value) => {
                        setStatusFilter(value);
                        setPage(1);
                    }}
                />
                <SelectField
                    label="البطولة"
                    value={competitionFilter}
                    placeholder="كل البطولات"
                    options={competitionOptions}
                    onChange={(value) => {
                        setCompetitionFilter(value);
                        setPage(1);
                    }}
                />
            </div>

            {serverList && remote.error ? (
                <EmptyState title="تعذّر جلب المباريات" description={remote.error} />
            ) : serverList && remote.loading && pageData.items.length === 0 ? (
                <p className="py-10 text-center text-ink-soft" role="status">
                    جارٍ تحميل المباريات...
                </p>
            ) : pageData.items.length === 0 ? (
                <EmptyState
                    title="مفيش مباريات مطابقة"
                    description="جرّب تغيير كلمة البحث أو الفلاتر، أو أضف مباراة جديدة."
                    action={
                        <Button onClick={() => setEditing("new")}>
                            إضافة مباراة
                        </Button>
                    }
                />
            ) : (
                <>
                    <ListCard>
                        <ul className="divide-y divide-white/5">
                            {pageData.items.map((match) => (
                                <li
                                    key={match.id}
                                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                                >
                                    <span className="flex shrink-0 -space-x-2" dir="ltr">
                                        <TeamLogo
                                            team={indexes.teams.get(match.homeTeamId) ?? { name: teamName(indexes, match.homeTeamId) }}
                                            className="size-10 ring-2 ring-navy-900"
                                        />
                                        <TeamLogo
                                            team={indexes.teams.get(match.awayTeamId) ?? { name: teamName(indexes, match.awayTeamId) }}
                                            className="size-10 ring-2 ring-navy-900"
                                        />
                                    </span>
                                    <div className="min-w-0 flex-1 basis-64">
                                        <p className="break-words font-bold">
                                            {teamName(indexes, match.homeTeamId)}{" "}
                                            <span className="font-score tabular-nums text-brand">
                                                {match.homeScore !== null &&
                                                match.awayScore !== null
                                                    ? `${match.homeScore} - ${match.awayScore}`
                                                    : "×"}
                                            </span>{" "}
                                            {teamName(indexes, match.awayTeamId)}
                                        </p>
                                        <p className="mt-0.5 break-words text-sm text-ink-soft">
                                            {groupContextLabel(indexes, match.groupId)}
                                            {match.round !== null
                                                ? ` — الجولة ${match.round}`
                                                : ""}
                                        </p>
                                        <p className="text-sm text-ink-soft">
                                            {formatShortDate(match.startsAt)}
                                            {match.startsAtIsDateOnly
                                                ? " — التوقيت غير محدد"
                                                : ` — ${formatMatchTime(match.startsAt)}`}
                                        </p>
                                    </div>
                                    <StatusBadge status={match.status} />
                                    <RowActions onEdit={() => setEditing(match)}>
                                        <DeleteAction
                                            collection="matches"
                                            id={match.id}
                                            label={matchLabel(indexes, match)}
                                            effect="المباراة هتتشال من القوائم، ولو كانت نتيجتها محسوبة في جدول مجموعتها فالجدول هيتغير فورًا في العرض المحلي."
                                        />
                                    </RowActions>
                                </li>
                            ))}
                        </ul>
                    </ListCard>
                    <Pagination
                        page={pageData.page}
                        pageCount={pageData.pageCount}
                        total={pageData.total}
                        onPage={setPage}
                    />
                </>
            )}

            {editing !== null ? (
                <MatchForm
                    match={editing === "new" ? null : editing}
                    onClose={() => setEditing(null)}
                />
            ) : null}
        </div>
    );
}

function MatchForm({
    match,
    onClose,
}: {
    match: Match | null;
    onClose: () => void;
}) {
    const { dataset, indexes, mode, upsert, toast, mergeItems } = useAdmin();

    const initial = useMemo<MatchFormValues>(() => {
        if (!dataset || !indexes || !match) {
            return {
                competitionId: "",
                seasonId: "",
                stageId: "",
                groupId: "",
                homeTeamId: "",
                awayTeamId: "",
                round: null,
                startsAt: fromDateTimeLocal(nowDateTimeLocal()),
                startsAtIsDateOnly: false,
                status: "scheduled",
                homeScore: null,
                awayScore: null,
                period: null,
                postponedTo: null,
                forfeitedByTeamId: null,
                statusNote: "",
                venueName: "",
                sourceName: "",
                sourceUrl: "",
            };
        }
        const stage = indexes.stageOfGroup.get(match.groupId);
        const season = stage ? indexes.seasonOfStage.get(stage.id) : undefined;
        const competition = indexes.competitionOfGroup.get(match.groupId);
        return {
            competitionId: competition?.id ?? "",
            seasonId: season?.id ?? "",
            stageId: stage?.id ?? "",
            groupId: match.groupId,
            homeTeamId: match.homeTeamId,
            awayTeamId: match.awayTeamId,
            round: match.round,
            startsAt: match.startsAt,
            startsAtIsDateOnly: match.startsAtIsDateOnly,
            status: match.status,
            homeScore: match.homeScore,
            awayScore: match.awayScore,
            period: match.period,
            postponedTo: match.postponedTo,
            forfeitedByTeamId: match.forfeitedByTeamId,
            statusNote: match.statusNote ?? "",
            venueName: match.venueName ?? "",
            sourceName: match.sourceName ?? "",
            sourceUrl: match.sourceUrl ?? "",
        };
    }, [dataset, indexes, match]);

    const form = useForm<MatchFormValues>({
        resolver: zodResolver(matchFormSchema) as Resolver<MatchFormValues>,
        defaultValues: initial,
    });
    const { control, handleSubmit, setValue, setError, formState } = form;
    const errors = formState.errors;

    const competitionId = useWatch({ control, name: "competitionId" });
    const seasonId = useWatch({ control, name: "seasonId" });
    const stageId = useWatch({ control, name: "stageId" });
    const groupId = useWatch({ control, name: "groupId" });
    const status = useWatch({ control, name: "status" });
    const homeTeamId = useWatch({ control, name: "homeTeamId" });
    const awayTeamId = useWatch({ control, name: "awayTeamId" });
    const homeScore = useWatch({ control, name: "homeScore" });
    const awayScore = useWatch({ control, name: "awayScore" });

    // Lite seed (Stage 4): participations + group matches are not in
    // the cold payload; fetch this group's slice when a group is chosen
    // so team options and the standings preview stay complete.
    // Phase 2: the fetch has an explicit loading/loaded/error state
    // tied to the groupId — the «المجموعة مفيهاش فرق» warning may only
    // appear after a successful load, never while loading or after a
    // swallowed failure. All pages are fetched (pageSize cap is 100).
    const [groupLoad, setGroupLoad] = useState<{
        groupId: string;
        status: "loaded" | "error";
    } | null>(null);
    const [groupRetry, setGroupRetry] = useState(0);
    const groupLoadStatus: "loading" | "loaded" | "error" | null = !groupId
        ? null
        : mode !== "database"
          ? "loaded"
          : groupLoad?.groupId === groupId
            ? groupLoad.status
            : "loading";

    useEffect(() => {
        if (mode !== "database" || !groupId) return;
        const controller = new AbortController();
        const loadAllPages = async (collection: "matches" | "participations") => {
            let fetched = 0;
            for (let page = 1; page <= 50; page += 1) {
                const response = await fetch(
                    `/api/admin/list?collection=${collection}&groupId=${encodeURIComponent(groupId)}&pageSize=100&page=${page}`,
                    {
                        headers: { accept: "application/json" },
                        signal: controller.signal,
                    },
                );
                if (!response.ok) {
                    throw new Error(`list ${collection} failed: ${response.status}`);
                }
                const data = (await response.json()) as {
                    items: { id: string }[];
                    total: number;
                };
                mergeItems(collection, data.items);
                fetched += data.items.length;
                if (fetched >= data.total || data.items.length === 0) break;
            }
        };
        void (async () => {
            try {
                await Promise.all([
                    loadAllPages("participations"),
                    loadAllPages("matches"),
                ]);
                if (!controller.signal.aborted) {
                    setGroupLoad({ groupId, status: "loaded" });
                }
            } catch {
                if (!controller.signal.aborted) {
                    setGroupLoad({ groupId, status: "error" });
                }
            }
        })();
        return () => controller.abort();
    }, [mode, groupId, mergeItems, groupRetry]);

    if (!dataset || !indexes) return null;

    const seasons = competitionId
        ? seasonsOfCompetition(dataset, competitionId)
        : [];
    const stages = seasonId ? stagesOfSeason(dataset, seasonId) : [];
    const groups = stageId ? groupsOfStage(dataset, stageId) : [];
    const groupTeams = groupId ? teamsOfGroup(dataset, indexes, groupId) : [];
    const teamOptions: SelectOption[] = groupTeams.map((team) => ({
        value: team.id,
        label: team.name,
    }));

    const showScore = SCORE_STATUSES.includes(status);

    function buildEntity(values: MatchFormValues, id: string): Match {
        return {
            id,
            groupId: values.groupId,
            round: values.round,
            homeTeamId: values.homeTeamId,
            awayTeamId: values.awayTeamId,
            venueId: match?.venueId ?? null,
            venueName: textOrNull(values.venueName),
            startsAt: values.startsAt,
            startsAtIsDateOnly: values.startsAtIsDateOnly,
            status: values.status,
            statusNote: textOrNull(values.statusNote),
            homeScore: SCORE_STATUSES.includes(values.status)
                ? values.homeScore
                : null,
            awayScore: SCORE_STATUSES.includes(values.status)
                ? values.awayScore
                : null,
            quarterScores: match?.quarterScores ?? null,
            period: values.status === "live" ? values.period : null,
            postponedTo:
                values.status === "postponed" ? values.postponedTo : null,
            forfeitedByTeamId:
                values.status === "forfeit" ? values.forfeitedByTeamId : null,
            sourceName: textOrNull(values.sourceName),
            sourceUrl: textOrNull(values.sourceUrl),
            updatedAt: new Date().toISOString(),
        };
    }

    async function onSubmit(values: MatchFormValues) {
        if (!indexes) return;
        if (values.homeTeamId && values.homeTeamId === values.awayTeamId) {
            setError("awayTeamId", {
                message: "الفريقين لازم يكونوا مختلفين.",
            });
            return;
        }
        // period/competitionId/stageId are UI-only fields the schema strips
        // from the parsed values, so read the period back from the form.
        const entity = buildEntity(
            {
                ...values,
                period: form.getValues("period"),
            },
            // New matches get a readable id (date + team slugs); an
            // existing match keeps its id forever, edits never re-mint.
            match?.id ??
                newMatchId({
                    startsAt: values.startsAt,
                    homeSlug: indexes.teams.get(values.homeTeamId)?.slug ?? "",
                    awaySlug: indexes.teams.get(values.awayTeamId)?.slug ?? "",
                }),
        );
        if (
            !(await upsert("matches", entity, matchLabel(indexes, entity), (info) => {
                if (info.field === "homeTeamId" || info.field === "awayTeamId")
                    setError(info.field, { message: info.message });
            }))
        )
            return;
        toast(
            match
                ? `اتحفظ تعديل مباراة «${matchLabel(indexes, entity)}» ${savedWhere(mode)}.`
                : `اتضافت مباراة «${matchLabel(indexes, entity)}» ${savedWhere(mode)}.`,
        );
        onClose();
    }

    return (
        <Modal
            title={match ? "تعديل مباراة" : "إضافة مباراة"}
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
                                onChange={(value) => {
                                    field.onChange(value);
                                    const nextSeasons = seasonsOfCompetition(
                                        dataset,
                                        value,
                                    );
                                    const season =
                                        nextSeasons.find(
                                            (item) => item.isCurrent,
                                        ) ?? nextSeasons[0];
                                    setValue("seasonId", season?.id ?? "");
                                    setValue("stageId", "");
                                    setValue("groupId", "");
                                    setValue("homeTeamId", "");
                                    setValue("awayTeamId", "");
                                }}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="seasonId"
                        render={({ field }) => (
                            <SelectField
                                label="الموسم"
                                value={field.value}
                                placeholder="اختر الموسم"
                                disabled={!competitionId}
                                error={errors.seasonId?.message}
                                options={seasons.map((season) => ({
                                    value: season.id,
                                    label: season.isCurrent
                                        ? `${season.label} (الحالي)`
                                        : season.label,
                                }))}
                                onChange={(value) => {
                                    field.onChange(value);
                                    setValue("stageId", "");
                                    setValue("groupId", "");
                                    setValue("homeTeamId", "");
                                    setValue("awayTeamId", "");
                                }}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="stageId"
                        render={({ field }) => (
                            <SelectField
                                label="المرحلة"
                                value={field.value}
                                placeholder="اختر المرحلة"
                                disabled={!seasonId}
                                error={errors.stageId?.message}
                                options={stages.map((stage) => ({
                                    value: stage.id,
                                    label: stage.name,
                                }))}
                                onChange={(value) => {
                                    field.onChange(value);
                                    setValue("groupId", "");
                                    setValue("homeTeamId", "");
                                    setValue("awayTeamId", "");
                                }}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="groupId"
                        render={({ field }) => (
                            <SelectField
                                label="المجموعة"
                                value={field.value}
                                placeholder="اختر المجموعة"
                                disabled={!stageId}
                                error={errors.groupId?.message}
                                options={groups.map((group) => ({
                                    value: group.id,
                                    label: group.name,
                                }))}
                                onChange={(value) => {
                                    field.onChange(value);
                                    setValue("homeTeamId", "");
                                    setValue("awayTeamId", "");
                                }}
                            />
                        )}
                    />
                </div>

                {groupId && groupLoadStatus === "loading" ? (
                    <p role="status" className="text-sm text-ink-soft">
                        جارٍ تحميل فرق المجموعة...
                    </p>
                ) : groupId && groupLoadStatus === "error" ? (
                    <div
                        role="alert"
                        className="flex flex-wrap items-center gap-3 rounded-card border border-status-live/40 bg-status-live/10 px-4 py-3 text-sm text-status-live"
                    >
                        <span>
                            تعذّر تحميل فرق المجموعة من الخادم، فمش معروف لسه
                            إذا كان فيها فرق مشاركة ولا لأ.
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                setGroupLoad(null);
                                setGroupRetry((tick) => tick + 1);
                            }}
                            className="inline-flex min-h-11 items-center rounded-chip border border-status-live/50 px-4 font-bold hover:bg-status-live hover:text-navy-900"
                        >
                            إعادة المحاولة
                        </button>
                    </div>
                ) : groupId &&
                  groupLoadStatus === "loaded" &&
                  groupTeams.length === 0 ? (
                    <p
                        role="alert"
                        className="rounded-card border border-amber/40 bg-amber/10 px-4 py-3 text-sm text-amber"
                    >
                        المجموعة دي مفيهاش فرق مشاركة لسه. أضف مشاركات الفرق من
                        شاشة البطولات الأول، وبعدين ارجع أضف المباراة.
                    </p>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-2">
                    <Controller
                        control={control}
                        name="homeTeamId"
                        render={({ field }) => (
                            <SelectField
                                label="الفريق صاحب الأرض"
                                value={field.value}
                                placeholder="اختر الفريق"
                                disabled={!groupId}
                                error={errors.homeTeamId?.message}
                                options={teamOptions}
                                onChange={field.onChange}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="awayTeamId"
                        render={({ field }) => (
                            <SelectField
                                label="الفريق الضيف"
                                value={field.value}
                                placeholder="اختر الفريق"
                                disabled={!groupId}
                                error={errors.awayTeamId?.message}
                                options={teamOptions}
                                onChange={field.onChange}
                            />
                        )}
                    />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <Controller
                        control={control}
                        name="startsAt"
                        render={({ field }) => (
                            <Field
                                label="موعد المباراة (بتوقيت القاهرة)"
                                error={errors.startsAt?.message}
                            >
                                <input
                                    type="datetime-local"
                                    value={toDateTimeLocal(field.value)}
                                    onChange={(event) =>
                                        field.onChange(
                                            fromDateTimeLocal(
                                                event.target.value,
                                            ),
                                        )
                                    }
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                    <Controller
                        control={control}
                        name="round"
                        render={({ field }) => (
                            <Field
                                label="رقم الجولة (اختياري)"
                                error={errors.round?.message}
                            >
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    value={field.value ?? ""}
                                    onChange={(event) =>
                                        field.onChange(
                                            numberOrNull(event.target.value),
                                        )
                                    }
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                </div>

                <Controller
                    control={control}
                    name="startsAtIsDateOnly"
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
                            المعروف هو يوم المباراة فقط، والتوقيت لسه مش محدد
                        </label>
                    )}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                    <Controller
                        control={control}
                        name="status"
                        render={({ field }) => (
                            <SelectField
                                label="حالة المباراة"
                                value={field.value}
                                error={errors.status?.message}
                                options={MATCH_STATUSES.map((item) => ({
                                    value: item,
                                    label: matchStatusLabels[item],
                                }))}
                                onChange={(value) => {
                                    const next = value as MatchStatus;
                                    field.onChange(next);
                                    // Scheduled/postponed/cancelled carry no
                                    // score (schema + Match type agree).
                                    if (!SCORE_STATUSES.includes(next)) {
                                        setValue("homeScore", null);
                                        setValue("awayScore", null);
                                    }
                                    if (next !== "live") setValue("period", null);
                                    if (next !== "postponed")
                                        setValue("postponedTo", null);
                                    if (next !== "forfeit" && next !== "awarded")
                                        setValue("forfeitedByTeamId", null);
                                }}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="venueName"
                        render={({ field }) => (
                            <Field
                                label="اسم الصالة / الملعب (اختياري)"
                                error={errors.venueName?.message}
                            >
                                <input
                                    type="text"
                                    value={field.value}
                                    onChange={field.onChange}
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                </div>

                {showScore ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Controller
                            control={control}
                            name="homeScore"
                            render={({ field }) => (
                                <Field
                                    label={`نتيجة ${homeTeamId ? teamName(indexes, homeTeamId) : "صاحب الأرض"}`}
                                    error={errors.homeScore?.message}
                                >
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min={0}
                                        value={field.value ?? ""}
                                        onChange={(event) =>
                                            field.onChange(
                                                numberOrNull(
                                                    event.target.value,
                                                ),
                                            )
                                        }
                                        className={`${inputClasses} font-score text-xl tabular-nums`}
                                    />
                                </Field>
                            )}
                        />
                        <Controller
                            control={control}
                            name="awayScore"
                            render={({ field }) => (
                                <Field
                                    label={`نتيجة ${awayTeamId ? teamName(indexes, awayTeamId) : "الضيف"}`}
                                    error={errors.awayScore?.message}
                                >
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min={0}
                                        value={field.value ?? ""}
                                        onChange={(event) =>
                                            field.onChange(
                                                numberOrNull(
                                                    event.target.value,
                                                ),
                                            )
                                        }
                                        className={`${inputClasses} font-score text-xl tabular-nums`}
                                    />
                                </Field>
                            )}
                        />
                    </div>
                ) : null}

                {status === "live" ? (
                    <Controller
                        control={control}
                        name="period"
                        render={({ field }) => (
                            <Field
                                label="الفترة الحالية (1-4، و5 فأكثر وقت إضافي)"
                                error={errors.period?.message}
                                className="sm:max-w-xs"
                            >
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    value={field.value ?? ""}
                                    onChange={(event) =>
                                        field.onChange(
                                            numberOrNull(event.target.value),
                                        )
                                    }
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                ) : null}

                {status === "postponed" ? (
                    <Controller
                        control={control}
                        name="postponedTo"
                        render={({ field }) => (
                            <Field
                                label="الموعد الجديد بعد التأجيل (لو اتحدد)"
                                error={errors.postponedTo?.message}
                                className="sm:max-w-xs"
                            >
                                <input
                                    type="datetime-local"
                                    value={toDateTimeLocal(field.value)}
                                    onChange={(event) =>
                                        field.onChange(
                                            event.target.value
                                                ? fromDateTimeLocal(
                                                      event.target.value,
                                                  )
                                                : null,
                                        )
                                    }
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                ) : null}

                {status === "forfeit" ? (
                    <Controller
                        control={control}
                        name="forfeitedByTeamId"
                        render={({ field }) => (
                            <SelectField
                                label="الفريق المنسحب"
                                value={field.value ?? ""}
                                placeholder="اختر الفريق المنسحب"
                                error={errors.forfeitedByTeamId?.message}
                                options={teamOptions.filter(
                                    (option) =>
                                        option.value === homeTeamId ||
                                        option.value === awayTeamId,
                                )}
                                onChange={(value) =>
                                    field.onChange(value || null)
                                }
                                className="sm:max-w-xs"
                            />
                        )}
                    />
                ) : null}

                <Controller
                    control={control}
                    name="statusNote"
                    render={({ field }) => (
                        <Field
                            label="ملحوظة الحالة (سبب التأجيل أو القرار...)"
                            error={errors.statusNote?.message}
                        >
                            <input
                                type="text"
                                value={field.value}
                                onChange={field.onChange}
                                className={inputClasses}
                            />
                        </Field>
                    )}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                    <Controller
                        control={control}
                        name="sourceName"
                        render={({ field }) => (
                            <Field
                                label="مصدر النتيجة (اختياري)"
                                error={errors.sourceName?.message}
                            >
                                <input
                                    type="text"
                                    value={field.value}
                                    onChange={field.onChange}
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                    <Controller
                        control={control}
                        name="sourceUrl"
                        render={({ field }) => (
                            <Field
                                label="رابط المصدر (اختياري)"
                                error={errors.sourceUrl?.message}
                            >
                                <input
                                    type="url"
                                    dir="ltr"
                                    value={field.value}
                                    onChange={field.onChange}
                                    className={`${inputClasses} text-start`}
                                />
                            </Field>
                        )}
                    />
                </div>

                {groupId ? (
                    <StandingsPreview
                        groupId={groupId}
                        draft={
                            homeTeamId && awayTeamId && homeTeamId !== awayTeamId
                                ? buildEntity(
                                      {
                                          ...initial,
                                          competitionId,
                                          seasonId,
                                          stageId,
                                          groupId,
                                          homeTeamId,
                                          awayTeamId,
                                          status,
                                          homeScore,
                                          awayScore,
                                      },
                                      match?.id ?? "draft-match",
                                  )
                                : null
                        }
                    />
                ) : null}

                <div className="flex flex-wrap gap-3 border-t border-white/10 pt-5">
                    <Button type="submit" disabled={formState.isSubmitting}>
                        {match ? "حفظ التعديل" : "إضافة المباراة"}
                    </Button>
                    <Button variant="secondary" onClick={onClose}>
                        إلغاء
                    </Button>
                </div>
            </form>
        </Modal>
    );
}

/** Before/after group table while a result is being edited. */
function StandingsPreview({
    groupId,
    draft,
}: {
    groupId: string;
    draft: Match | null;
}) {
    const { dataset, indexes } = useAdmin();

    const preview = useMemo(() => {
        if (!dataset || !indexes) return null;
        const group = indexes.groups.get(groupId);
        const stage = indexes.stageOfGroup.get(groupId);
        if (!group || !stage) return null;
        const participations = dataset.participations.filter(
            (participation) => participation.groupId === groupId,
        );
        const teams = teamsOfGroup(dataset, indexes, groupId);
        const groupMatches = dataset.matches.filter(
            (item) => item.groupId === groupId,
        );
        try {
            const before = computeStandings({
                group,
                stage,
                participations,
                matches: groupMatches,
                teams,
            });
            const afterMatches = draft
                ? [
                      ...groupMatches.filter((item) => item.id !== draft.id),
                      draft,
                  ]
                : groupMatches;
            const after = computeStandings({
                group,
                stage,
                participations,
                matches: afterMatches,
                teams,
            });
            return { before, after };
        } catch {
            return null;
        }
    }, [dataset, indexes, groupId, draft]);

    if (!preview || preview.before.length === 0) return null;

    const beforeRank = new Map(
        preview.before.map((row) => [row.teamId, row.rank]),
    );
    const changed = preview.after.some(
        (row) => beforeRank.get(row.teamId) !== row.rank,
    );

    return (
        <section
            aria-label="معاينة جدول المجموعة"
            className="rounded-card border border-white/10 bg-navy-900/50 p-4"
        >
            <h3 className="font-bold">
                معاينة جدول المجموعة قبل الحفظ وبعده
            </h3>
            <p className="mt-1 text-sm text-ink-soft">
                {draft
                    ? changed
                        ? "النتيجة الحالية في الفورم هتغيّر ترتيب فرق في الجدول — راجع «بعد الحفظ» قبل ما تحفظ."
                        : "النتيجة الحالية في الفورم مش هتغيّر ترتيب الفرق في الجدول."
                    : "اختر الفريقين واكتب النتيجة عشان تشوف أثرها على الجدول قبل الحفظ."}
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
                <MiniStandings title="قبل الحفظ" rows={preview.before} />
                <MiniStandings
                    title="بعد الحفظ"
                    rows={preview.after}
                    beforeRank={beforeRank}
                />
            </div>
        </section>
    );
}

function MiniStandings({
    title,
    rows,
    beforeRank,
}: {
    title: string;
    rows: StandingView[];
    beforeRank?: Map<string, number>;
}) {
    return (
        <div className="min-w-0">
            <h4 className="mb-2 text-sm font-bold text-ink-soft">{title}</h4>
            <div className="overflow-x-auto rounded-chip border border-white/10">
                <table className="w-full min-w-[19rem] text-sm">
                    <thead>
                        <tr className="bg-white/5 text-ink-soft">
                            <th scope="col" className="px-2 py-2 text-start font-medium">
                                #
                            </th>
                            <th scope="col" className="px-2 py-2 text-start font-medium">
                                الفريق
                            </th>
                            <th scope="col" className="px-2 py-2 font-medium">
                                لعب
                            </th>
                            <th scope="col" className="px-2 py-2 font-medium">
                                فارق
                            </th>
                            <th scope="col" className="px-2 py-2 font-medium">
                                نقاط
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => {
                            const moved =
                                beforeRank !== undefined &&
                                beforeRank.get(row.teamId) !== undefined &&
                                beforeRank.get(row.teamId) !== row.rank;
                            return (
                                <tr
                                    key={row.teamId}
                                    className={`border-t border-white/5 ${
                                        moved ? "bg-brand/10" : ""
                                    }`}
                                >
                                    <td className="px-2 py-2 font-score tabular-nums">
                                        {row.rank}
                                        {moved ? (
                                            <span className="text-brand">
                                                {" "}
                                                (كان {beforeRank?.get(row.teamId)})
                                            </span>
                                        ) : null}
                                    </td>
                                    <td className="min-w-0 break-words px-2 py-2 font-medium">
                                        {row.team.name}
                                    </td>
                                    <td className="px-2 py-2 text-center font-score tabular-nums">
                                        {formatNumber(row.played)}
                                    </td>
                                    <td className="px-2 py-2 text-center font-score tabular-nums">
                                        {row.scoreDiff > 0
                                            ? `+${row.scoreDiff}`
                                            : row.scoreDiff}
                                    </td>
                                    <td className="px-2 py-2 text-center font-score font-bold tabular-nums text-brand">
                                        {formatNumber(row.leaguePoints)}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
