"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { FanPoll } from "@/components/poll/fan-poll";
// Type-only: the canvas generator loads lazily on generate (Stage 4).
import type { ShareCardPayload } from "@/components/share/share-card";
import { formatMatchTime, formatShortDate } from "@/lib/format";
import { computeStandings } from "@/lib/standings";
import { useAdmin } from "./admin-provider";
import {
    competitionName,
    groupContextLabel,
    matchLabel,
    teamName,
    teamsOfGroup,
} from "./helpers";
import { TestCleanup } from "./test-cleanup";
import { PageHeader, SearchableSelect, SelectField } from "./ui";

// Tools screen: pick an upcoming match to preview the fan poll exactly as
// visitors see it, and generate a downloadable share card from real data.
// Choosing a match here does not change the public site; poll numbers
// are the real collective votes from Neon.

type CardKind = "upcoming" | "result" | "leader";

export function ToolsScreen() {
    const { dataset, indexes, toast, ensureCollections } = useAdmin();

    // Lite seed (Stage 4): this screen needs matches + participations
    // in full; load them on demand instead of on every dashboard open.
    useEffect(() => {
        void ensureCollections(["matches", "participations"]);
    }, [ensureCollections]);
    const [selectedMatchId, setSelectedMatchId] = useState("");
    const [cardKind, setCardKind] = useState<CardKind>("upcoming");
    const [cardUrl, setCardUrl] = useState<string | null>(null);
    const [generating, setGenerating] = useState(false);

    const upcoming = useMemo(() => {
        if (!dataset) return [];
        return dataset.matches
            .filter((match) => match.status === "scheduled")
            .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    }, [dataset]);

    const [now] = useState(() => Date.now());
    const defaultMatchId = useMemo(() => {
        const future = upcoming.find(
            (match) => Date.parse(match.startsAt) > now,
        );
        return (future ?? upcoming[0])?.id ?? "";
    }, [upcoming, now]);

    const matchId = selectedMatchId || defaultMatchId;
    const match = dataset?.matches.find((item) => item.id === matchId);

    useEffect(() => {
        return () => {
            if (cardUrl) URL.revokeObjectURL(cardUrl);
        };
    }, [cardUrl]);

    if (!dataset || !indexes) return null;

    const matchOptions = upcoming.map((item) => ({
        value: item.id,
        label: `${matchLabel(indexes, item)} — ${formatShortDate(item.startsAt)} — ${competitionName(indexes, indexes.competitionOfGroup.get(item.groupId)?.id ?? "")}`,
    }));

    const homeTeam = match ? indexes.teams.get(match.homeTeamId) : undefined;
    const awayTeam = match ? indexes.teams.get(match.awayTeamId) : undefined;
    const competition = match
        ? indexes.competitionOfGroup.get(match.groupId)
        : undefined;
    const hasResult =
        match !== undefined &&
        match.homeScore !== null &&
        match.awayScore !== null;

    function buildPayload(): ShareCardPayload | null {
        if (!match || !dataset || !indexes) return null;
        const competitionLabel = competition?.name ?? "كرة السلة المصرية";
        const dateLabel = formatShortDate(match.startsAt);
        if (cardKind === "result") {
            if (!hasResult) return null;
            return {
                kind: "result",
                competition: competitionLabel,
                homeName: teamName(indexes, match.homeTeamId),
                awayName: teamName(indexes, match.awayTeamId),
                homeScore: match.homeScore as number,
                awayScore: match.awayScore as number,
                dateLabel,
            };
        }
        if (cardKind === "leader") {
            const group = indexes.groups.get(match.groupId);
            const stage = indexes.stageOfGroup.get(match.groupId);
            if (!group || !stage) return null;
            const rows = computeStandings({
                group,
                stage,
                participations: dataset.participations.filter(
                    (participation) => participation.groupId === group.id,
                ),
                matches: dataset.matches.filter(
                    (item) => item.groupId === group.id,
                ),
                teams: teamsOfGroup(dataset, indexes, group.id),
            });
            if (rows.length === 0) return null;
            return {
                kind: "leader",
                competition: competitionLabel,
                groupLabel: groupContextLabel(indexes, group.id),
                rows: rows.slice(0, 8).map((row) => ({
                    rank: row.rank,
                    teamName: row.team.name,
                    points: row.leaguePoints,
                })),
            };
        }
        return {
            kind: "upcoming",
            competition: competitionLabel,
            homeName: teamName(indexes, match.homeTeamId),
            awayName: teamName(indexes, match.awayTeamId),
            dateLabel,
            timeLabel: match.startsAtIsDateOnly
                ? undefined
                : formatMatchTime(match.startsAt),
        };
    }

    async function generate() {
        const payload = buildPayload();
        if (!payload) {
            toast(
                cardKind === "result"
                    ? "المباراة المختارة مفيهاش نتيجة لسه، فمش ممكن توليد بطاقة نتيجة."
                    : "تعذّر تجهيز بيانات البطاقة من المباراة المختارة.",
                "error",
            );
            return;
        }
        setGenerating(true);
        try {
            const { generateShareCard } = await import("@/components/share/share-card");
            const blob = await generateShareCard(payload);
            setCardUrl((previous) => {
                if (previous) URL.revokeObjectURL(previous);
                return URL.createObjectURL(blob);
            });
            toast("اتولدت بطاقة المشاركة — عاينها ونزّلها من تحت.");
        } catch {
            toast("تعذّر توليد بطاقة المشاركة على هذا الجهاز.", "error");
        } finally {
            setGenerating(false);
        }
    }

    const payloadForName = buildPayload();

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="التصويت والمشاركة"
                description="اختر مباراة قادمة لمعاينة تصويت الجمهور «مين هيكسب؟» زي ما الزائر بيشوفه، وولّد بطاقة مشاركة من بيانات المباراة أو جدول مجموعتها."
            />

            {upcoming.length === 0 || !match ? (
                <EmptyState
                    title="مفيش مباريات قادمة"
                    description="التصويت وبطاقات المشاركة بيشتغلوا على مباراة قادمة. أضف مباراة بحالة «قادمة» من شاشة المباريات الأول."
                    action={<Button href="/admin/matches">الذهاب للمباريات</Button>}
                />
            ) : (
                <>
                    <Card variant="solid" className="p-5">
                        <SearchableSelect
                            label="المباراة القادمة"
                            value={matchId}
                            placeholder="ابحث باسم فريق أو بطولة..."
                            hint="الاختيار هنا للمعاينة فقط ومش بيغيّر تصويت الموقع العام. النسب من أصوات الجمهور الحقيقية في قاعدة البيانات."
                            options={matchOptions}
                            onChange={(value) => {
                                setSelectedMatchId(value);
                                setCardUrl(null);
                            }}
                        />
                        <p className="mt-3 break-words text-sm text-ink-soft">
                            {groupContextLabel(indexes, match.groupId)} —{" "}
                            {formatShortDate(match.startsAt)}
                            {match.startsAtIsDateOnly
                                ? " — التوقيت غير محدد"
                                : ` — ${formatMatchTime(match.startsAt)}`}
                        </p>
                    </Card>

                    <section aria-label="معاينة تصويت الجمهور">
                        <h2 className="font-display text-2xl">
                            معاينة تصويت الجمهور
                        </h2>
                        <span
                            aria-hidden="true"
                            className="mt-2 block h-1 w-14 rounded-full bg-brand"
                        />
                        {homeTeam && awayTeam ? (
                            <div className="mt-4 max-w-2xl">
                                <FanPoll
                                    key={match.id}
                                    match={{
                                        id: match.id,
                                        status: match.status,
                                        startsAt: match.startsAt,
                                        startsAtIsDateOnly:
                                            match.startsAtIsDateOnly,
                                        competitionName:
                                            competition?.name ??
                                            "كرة السلة المصرية",
                                        dateLabel: formatShortDate(
                                            match.startsAt,
                                        ),
                                        timeLabel: match.startsAtIsDateOnly
                                            ? null
                                            : formatMatchTime(match.startsAt),
                                        homeTeam,
                                        awayTeam,
                                    }}
                                />
                            </div>
                        ) : (
                            <EmptyState
                                className="mt-4"
                                title="فرق المباراة مش مكتملة"
                                description="المباراة المختارة مرتبطة بفريق مش موجود في البيانات، فمش ممكن عرض التصويت."
                            />
                        )}
                    </section>

                    <section aria-label="بطاقة المشاركة">
                        <h2 className="font-display text-2xl">
                            بطاقة مشاركة
                        </h2>
                        <span
                            aria-hidden="true"
                            className="mt-2 block h-1 w-14 rounded-full bg-brand"
                        />
                        <Card variant="solid" className="mt-4 p-5">
                            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
                                <SelectField
                                    label="نوع البطاقة"
                                    value={cardKind}
                                    options={[
                                        {
                                            value: "upcoming",
                                            label: "مباراة قادمة",
                                        },
                                        {
                                            value: "result",
                                            label: hasResult
                                                ? "نتيجة مباراة"
                                                : "نتيجة مباراة (المختارة مفيهاش نتيجة)",
                                        },
                                        {
                                            value: "leader",
                                            label: "صدارة جدول المجموعة",
                                        },
                                    ]}
                                    onChange={(value) => {
                                        setCardKind(value as CardKind);
                                        setCardUrl(null);
                                    }}
                                />
                                <Button
                                    onClick={() => void generate()}
                                    disabled={generating}
                                >
                                    {generating
                                        ? "جارٍ التوليد..."
                                        : "توليد البطاقة"}
                                </Button>
                            </div>

                            {cardUrl ? (
                                <div className="mt-5 flex flex-col items-start gap-4">
                                    {/* Generated PNG preview (blob URL) */}
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={cardUrl}
                                        alt={`بطاقة مشاركة: ${matchLabel(indexes, match)}`}
                                        className="w-full max-w-sm rounded-card border border-white/10"
                                    />
                                    <a
                                        href={cardUrl}
                                        download={
                                            payloadForName
                                                ? `egy-basketball-${payloadForName.kind}.png`
                                                : "egy-basketball-card.png"
                                        }
                                        className="inline-flex min-h-11 items-center justify-center rounded-chip bg-brand px-5 font-bold text-navy-900 transition-colors hover:bg-brand-hover"
                                    >
                                        تنزيل البطاقة PNG
                                    </a>
                                </div>
                            ) : (
                                <p className="mt-4 text-sm text-ink-soft">
                                    البطاقة بتتولد من بيانات المباراة المختارة
                                    نفسها (1080×1350) وتقدر تنزّلها وتنشرها
                                    يدويًا.
                                </p>
                            )}
                        </Card>
                    </section>
                </>
            )}

            <TestCleanup />
        </div>
    );
}
