"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { TeamLogo } from "@/components/ui/team-logo";
import { formatNumber } from "@/lib/format";
import {
    competitionScopeLabels,
    getAgeGroupLabel,
    getGenderLabel,
    stageTypeLabels,
} from "@/lib/labels";
import type {
    Competition,
    Group,
    Season,
    Stage,
    TeamParticipation,
} from "@/types";
import { useAdmin } from "./admin-provider";
import { CascadeFields, emptyCascade, type CascadeValue } from "./cascade-fields";
import {
    CompetitionForm,
    GroupForm,
    ParticipationForm,
    SeasonForm,
    StageForm,
} from "./competition-forms";
import {
    competitionName,
    groupContextLabel,
    matchesSearch,
    teamName,
} from "./helpers";
import {
    DeleteAction,
    ListCard,
    PageHeader,
    Pagination,
    RowActions,
    SearchInput,
    paginate,
} from "./ui";

// Competitions screen: five linked tabs — competitions, seasons, stages,
// groups and team participations — each with full local CRUD.

const PER_PAGE = 20;

function ListSection<T extends { id: string }>({
    items,
    addLabel,
    onAdd,
    emptyTitle,
    emptyDescription,
    renderRow,
}: {
    items: readonly T[];
    addLabel: string;
    onAdd: () => void;
    emptyTitle: string;
    emptyDescription: string;
    renderRow: (item: T) => ReactNode;
}) {
    const [page, setPage] = useState(1);
    const pageData = paginate(items, page, PER_PAGE);
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-soft">
                    الإجمالي:{" "}
                    <span className="font-score tabular-nums text-ink">
                        {formatNumber(items.length)}
                    </span>
                </p>
                <Button onClick={onAdd}>{addLabel}</Button>
            </div>
            {pageData.items.length === 0 ? (
                <EmptyState
                    title={emptyTitle}
                    description={emptyDescription}
                    action={<Button onClick={onAdd}>{addLabel}</Button>}
                />
            ) : (
                <>
                    <ListCard>
                        <ul className="divide-y divide-white/5">
                            {pageData.items.map((item) => (
                                <li
                                    key={item.id}
                                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                                >
                                    {renderRow(item)}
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
        </div>
    );
}

function SearchableList<T extends { id: string }>({
    items,
    haystack,
    searchLabel,
    searchPlaceholder,
    ...rest
}: {
    items: readonly T[];
    haystack: (item: T) => string;
    searchLabel: string;
    searchPlaceholder: string;
    addLabel: string;
    onAdd: () => void;
    emptyTitle: string;
    emptyDescription: string;
    renderRow: (item: T) => ReactNode;
}) {
    const [query, setQuery] = useState("");
    const filtered = useMemo(
        () => items.filter((item) => matchesSearch(haystack(item), query)),
        [items, haystack, query],
    );
    return (
        <div className="flex flex-col gap-4">
            <SearchInput
                label={searchLabel}
                placeholder={searchPlaceholder}
                value={query}
                onChange={setQuery}
                className="max-w-xl"
            />
            <ListSection items={filtered} {...rest} />
        </div>
    );
}

function RowText({
    title,
    subtitle,
}: {
    title: string;
    subtitle?: string;
}) {
    return (
        <div className="min-w-0 flex-1 basis-64">
            <p className="break-words font-bold">{title}</p>
            {subtitle ? (
                <p className="mt-0.5 break-words text-sm text-ink-soft">
                    {subtitle}
                </p>
            ) : null}
        </div>
    );
}

export function CompetitionsScreen() {
    const { dataset, indexes, ensureCollections, counts } = useAdmin();

    // Lite seed (Stage 4): participations load in full only when this
    // screen opens (group team counts + participation management).
    useEffect(() => {
        void ensureCollections(["participations"]);
    }, [ensureCollections]);
    const [competitionForm, setCompetitionForm] = useState<
        Competition | "new" | null
    >(null);
    const [seasonForm, setSeasonForm] = useState<Season | "new" | null>(null);
    const [stageForm, setStageForm] = useState<Stage | "new" | null>(null);
    const [groupForm, setGroupForm] = useState<Group | "new" | null>(null);
    const [participationFormOpen, setParticipationFormOpen] = useState(false);
    const [participationCascade, setParticipationCascade] =
        useState<CascadeValue>(emptyCascade);

    const seasonsSorted = useMemo(() => {
        if (!dataset || !indexes) return [];
        return [...dataset.seasons].sort((a, b) =>
            competitionName(indexes, a.competitionId).localeCompare(
                competitionName(indexes, b.competitionId),
                "ar",
            ),
        );
    }, [dataset, indexes]);

    const stagesSorted = useMemo(() => {
        if (!dataset || !indexes) return [];
        return [...dataset.stages].sort((a, b) => {
            const seasonA = indexes.seasonOfStage.get(a.id);
            const seasonB = indexes.seasonOfStage.get(b.id);
            const nameA = seasonA
                ? competitionName(indexes, seasonA.competitionId)
                : "";
            const nameB = seasonB
                ? competitionName(indexes, seasonB.competitionId)
                : "";
            return nameA.localeCompare(nameB, "ar") || a.order - b.order;
        });
    }, [dataset, indexes]);

    const groupsSorted = useMemo(() => {
        if (!dataset || !indexes) return [];
        return [...dataset.groups].sort((a, b) =>
            groupContextLabel(indexes, a.id).localeCompare(
                groupContextLabel(indexes, b.id),
                "ar",
            ),
        );
    }, [dataset, indexes]);

    if (!dataset || !indexes) return null;

    const groupParticipations: TeamParticipation[] =
        participationCascade.groupId
            ? dataset.participations.filter(
                  (participation) =>
                      participation.groupId === participationCascade.groupId,
              )
            : [];

    const tabs = [
        {
            id: "competitions",
            label: `البطولات (${formatNumber(dataset.competitions.length)})`,
            content: (
                <SearchableList
                    items={dataset.competitions}
                    haystack={(competition) =>
                        `${competition.name} ${competition.nameEn ?? ""} ${competition.slug}`
                    }
                    searchLabel="بحث في البطولات"
                    searchPlaceholder="ابحث باسم البطولة..."
                    addLabel="إضافة بطولة"
                    onAdd={() => setCompetitionForm("new")}
                    emptyTitle="مفيش بطولات مطابقة"
                    emptyDescription="جرّب كلمة بحث تانية أو أضف بطولة جديدة."
                    renderRow={(competition) => {
                        const governorate = competition.governorateId
                            ? dataset.governorates.find(
                                  (item) => item.id === competition.governorateId,
                              )
                            : undefined;
                        return (
                            <>
                                <TeamLogo team={competition} className="size-11" />
                                <RowText
                                    title={competition.name}
                                    subtitle={[
                                        getAgeGroupLabel(competition.ageGroup),
                                        getGenderLabel(
                                            competition.gender,
                                            competition.ageGroup,
                                        ),
                                        governorate?.name ??
                                            competitionScopeLabels[
                                                competition.scope
                                            ],
                                        `/${competition.slug}`,
                                    ].join(" — ")}
                                />
                                <RowActions
                                    onEdit={() =>
                                        setCompetitionForm(competition)
                                    }
                                >
                                    <DeleteAction
                                        collection="competitions"
                                        id={competition.id}
                                        label={competition.name}
                                        effect="البطولة هتتشال من العرض المحلي. لو ليها مواسم أو مراحل أو مباريات مرتبطة، الحذف هيتمنع لحد ما تحذف المرتبط بيها الأول."
                                    />
                                </RowActions>
                            </>
                        );
                    }}
                />
            ),
        },
        {
            id: "seasons",
            label: `المواسم (${formatNumber(dataset.seasons.length)})`,
            content: (
                <SearchableList
                    items={seasonsSorted}
                    haystack={(season) =>
                        `${competitionName(indexes, season.competitionId)} ${season.label}`
                    }
                    searchLabel="بحث في المواسم"
                    searchPlaceholder="ابحث باسم البطولة أو الموسم..."
                    addLabel="إضافة موسم"
                    onAdd={() => setSeasonForm("new")}
                    emptyTitle="مفيش مواسم مطابقة"
                    emptyDescription="جرّب كلمة بحث تانية أو أضف موسمًا جديدًا لبطولة."
                    renderRow={(season) => (
                        <>
                            <RowText
                                title={`${competitionName(indexes, season.competitionId)} — ${season.label}`}
                                subtitle={[
                                    season.isCurrent ? "الموسم الحالي" : null,
                                    season.startDate
                                        ? `من ${season.startDate}`
                                        : null,
                                    season.endDate
                                        ? `إلى ${season.endDate}`
                                        : null,
                                ]
                                    .filter(Boolean)
                                    .join(" — ")}
                            />
                            <RowActions onEdit={() => setSeasonForm(season)}>
                                <DeleteAction
                                    collection="seasons"
                                    id={season.id}
                                    label={`موسم ${season.label}`}
                                    effect="الموسم هيتشال من العرض المحلي. لو ليه مراحل مرتبطة، الحذف هيتمنع لحد ما تحذف المراحل الأول."
                                />
                            </RowActions>
                        </>
                    )}
                />
            ),
        },
        {
            id: "stages",
            label: `المراحل (${formatNumber(dataset.stages.length)})`,
            content: (
                <SearchableList
                    items={stagesSorted}
                    haystack={(stage) => {
                        const season = indexes.seasonOfStage.get(stage.id);
                        const competition = season
                            ? indexes.competitionOfSeason.get(season.id)
                            : undefined;
                        return `${competition?.name ?? ""} ${season?.label ?? ""} ${stage.name}`;
                    }}
                    searchLabel="بحث في المراحل"
                    searchPlaceholder="ابحث باسم البطولة أو المرحلة..."
                    addLabel="إضافة مرحلة"
                    onAdd={() => setStageForm("new")}
                    emptyTitle="مفيش مراحل مطابقة"
                    emptyDescription="جرّب كلمة بحث تانية أو أضف مرحلة جديدة لموسم."
                    renderRow={(stage) => {
                        const season = indexes.seasonOfStage.get(stage.id);
                        const competition = season
                            ? indexes.competitionOfSeason.get(season.id)
                            : undefined;
                        return (
                            <>
                                <RowText
                                    title={stage.name}
                                    subtitle={[
                                        competition?.name,
                                        season?.label,
                                        stageTypeLabels[stage.type],
                                        `الترتيب ${stage.order}`,
                                        `نقاط الفوز ${stage.scoringRules.winPoints} / الخسارة ${stage.scoringRules.lossPoints}`,
                                    ]
                                        .filter(Boolean)
                                        .join(" — ")}
                                />
                                <RowActions onEdit={() => setStageForm(stage)}>
                                    <DeleteAction
                                        collection="stages"
                                        id={stage.id}
                                        label={stage.name}
                                        effect="المرحلة هتتشال من العرض المحلي. لو ليها مجموعات مرتبطة، الحذف هيتمنع لحد ما تحذف المجموعات الأول."
                                    />
                                </RowActions>
                            </>
                        );
                    }}
                />
            ),
        },
        {
            id: "groups",
            label: `المجموعات (${formatNumber(dataset.groups.length)})`,
            content: (
                <SearchableList
                    items={groupsSorted}
                    haystack={(group) => groupContextLabel(indexes, group.id)}
                    searchLabel="بحث في المجموعات"
                    searchPlaceholder="ابحث باسم البطولة أو المجموعة..."
                    addLabel="إضافة مجموعة"
                    onAdd={() => setGroupForm("new")}
                    emptyTitle="مفيش مجموعات مطابقة"
                    emptyDescription="جرّب كلمة بحث تانية أو أضف مجموعة جديدة لمرحلة."
                    renderRow={(group) => {
                        const teamCount =
                            indexes.teamIdsOfGroup.get(group.id)?.length ?? 0;
                        return (
                            <>
                                <RowText
                                    title={group.name}
                                    subtitle={`${groupContextLabel(indexes, group.id)} — ${formatNumber(teamCount)} فريق مشارك${group.isProvisional ? " — جدول مؤقت" : ""}`}
                                />
                                <RowActions onEdit={() => setGroupForm(group)}>
                                    <DeleteAction
                                        collection="groups"
                                        id={group.id}
                                        label={group.name}
                                        effect="المجموعة هتتشال من العرض المحلي. لو ليها مشاركات أو مباريات مرتبطة، الحذف هيتمنع لحد ما تحذف المرتبط بيها الأول."
                                    />
                                </RowActions>
                            </>
                        );
                    }}
                />
            ),
        },
        {
            id: "participations",
            label: `المشاركات (${formatNumber(counts?.participations ?? dataset.participations.length)})`,
            content: (
                <div className="flex flex-col gap-4">
                    <CascadeFields
                        dataset={dataset}
                        value={participationCascade}
                        depth="group"
                        onChange={setParticipationCascade}
                    />
                    {!participationCascade.groupId ? (
                        <EmptyState
                            title="اختر مجموعة الأول"
                            description="حدد البطولة والموسم والمرحلة والمجموعة عشان تشوف الفرق المشاركة فيها وتديرها."
                        />
                    ) : (
                        <ListSection
                            items={groupParticipations}
                            addLabel="إضافة فريق للمجموعة"
                            onAdd={() => setParticipationFormOpen(true)}
                            emptyTitle="المجموعة دي مفيهاش فرق لسه"
                            emptyDescription="أضف الفرق المشاركة عشان تقدر تضيف مباريات المجموعة وتحسب جدولها."
                            renderRow={(participation) => (
                                <>
                                    <TeamLogo
                                        team={indexes.teams.get(participation.teamId) ?? { name: teamName(indexes, participation.teamId) }}
                                        className="size-11"
                                    />
                                    <RowText
                                        title={teamName(
                                            indexes,
                                            participation.teamId,
                                        )}
                                        subtitle={groupContextLabel(
                                            indexes,
                                            participation.groupId,
                                        )}
                                    />
                                    <DeleteAction
                                        collection="participations"
                                        id={participation.id}
                                        label={teamName(
                                            indexes,
                                            participation.teamId,
                                        )}
                                        effect="الفريق هيتشال من جدول المجموعة دي في العرض المحلي. لو ليه مباريات في المجموعة، الحذف هيتمنع لحد ما تحذف مبارياته الأول."
                                    />
                                </>
                            )}
                        />
                    )}
                </div>
            ),
        },
    ];

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="البطولات"
                description="إدارة تسلسل البطولة كاملًا: بطولة ثم موسم ثم مرحلة ثم مجموعة ثم مشاركات الفرق. كل خطوة مربوطة باللي قبلها."
            />
            <Tabs tabs={tabs} label="أقسام إدارة البطولات" />

            {competitionForm !== null ? (
                <CompetitionForm
                    competition={
                        competitionForm === "new" ? null : competitionForm
                    }
                    onClose={() => setCompetitionForm(null)}
                />
            ) : null}
            {seasonForm !== null ? (
                <SeasonForm
                    season={seasonForm === "new" ? null : seasonForm}
                    onClose={() => setSeasonForm(null)}
                />
            ) : null}
            {stageForm !== null ? (
                <StageForm
                    stage={stageForm === "new" ? null : stageForm}
                    onClose={() => setStageForm(null)}
                />
            ) : null}
            {groupForm !== null ? (
                <GroupForm
                    group={groupForm === "new" ? null : groupForm}
                    onClose={() => setGroupForm(null)}
                />
            ) : null}
            {participationFormOpen ? (
                <ParticipationForm
                    preset={participationCascade}
                    onClose={() => setParticipationFormOpen(false)}
                />
            ) : null}
        </div>
    );
}
