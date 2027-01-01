import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { TeamLogo } from "@/components/ui/team-logo";
import { standingZoneLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import type { Group, ID, ScoringRules, StandingView, StandingZoneKind } from "@/types";

type StandingsTableProps = {
    rows: readonly StandingView[];
    /** Read by screen readers as the table title, for example the group name. */
    caption: string;
    /** Highlights one team, for example on that team's own page. */
    highlightTeamId?: ID;
    /** Zones, provisional flag and notes of the group this table belongs to. */
    group?: Pick<Group, "zones" | "isProvisional" | "notes">;
    /**
     * The stage's points rules. When a team has forfeited, the table shows
     * the forfeit count and explains that a forfeit earns forfeitPoints
     * (usually 0) while an ordinary loss earns lossPoints — otherwise the
     * points total looks like an arithmetic error. Never hard-coded.
     */
    scoringRules?: ScoringRules;
    className?: string;
};

const zoneDotClasses: Record<StandingZoneKind, string> = {
    champion: "bg-brand",
    promotion: "bg-status-finished",
    playoff: "bg-status-live",
    relegation: "bg-status-cancelled",
};

function formatDiff(value: number): string {
    return value > 0 ? `+${value}` : String(value);
}

const numberCell = "font-score px-1.5 py-3 text-center text-base tabular-nums sm:px-2 sm:text-lg";

/** Last-five form dots, oldest first, with the current streak beside them. */
function FormCell({ row }: { row: StandingView }) {
    if (row.form.length === 0) return <span className="text-ink-muted">-</span>;
    const label = row.form.map((result) => (result === "win" ? "فوز" : "خسارة")).join("، ");
    return (
        <span className="inline-flex items-center gap-2">
            <span className="inline-flex gap-1" role="img" aria-label={`آخر النتائج: ${label}`}>
                {row.form.map((result, index) => (
                    <span
                        key={index}
                        aria-hidden="true"
                        className={`flex size-5 items-center justify-center rounded-full text-[11px] font-bold ${
                            result === "win"
                                ? "bg-status-scheduled-surface text-status-scheduled"
                                : "bg-status-live-surface text-status-live"
                        }`}
                    >
                        {result === "win" ? "ف" : "خ"}
                    </span>
                ))}
            </span>
            {row.streak && row.streak.count >= 2 ? (
                <span
                    className={`hidden text-xs font-medium 2xl:inline ${
                        row.streak.type === "win" ? "text-status-scheduled" : "text-status-live"
                    }`}
                >
                    {row.streak.type === "win" ? "فاز" : "خسر"} {row.streak.count} على التوالي
                </span>
            ) : null}
        </span>
    );
}

export function StandingsTable({
    rows,
    caption,
    highlightTeamId,
    group,
    scoringRules,
    className = "",
}: StandingsTableProps) {
    const hasForfeits = rows.some((row) => row.forfeits > 0);
    // Group notes explain the table, so they show even when there is no
    // table yet (phase 4: they used to vanish with the empty state).
    const notes =
        group && group.notes.length > 0 ? (
            <div className="mt-2 flex flex-col gap-1 text-sm text-ink-muted">
                {group.notes.map((note) => (
                    <p key={note}>{note}</p>
                ))}
            </div>
        ) : null;
    if (rows.length === 0) {
        return (
            <div className={className}>
                <EmptyState title="لا توجد فرق في هذه المجموعة" />
                {notes}
            </div>
        );
    }

    // Before the first game every team has zero stats, so a message is clearer than a table of zeros.
    if (rows.every((row) => row.played === 0)) {
        return (
            <div className={className}>
                <EmptyState
                    title="الترتيب سيظهر بعد أول مباراة"
                    description="لم تُلعب أي مباراة في هذه المجموعة بعد."
                />
                {notes}
            </div>
        );
    }

    return (
        <Card variant="solid" className={`overflow-hidden ${className}`}>
            {group?.isProvisional ? (
                <p className="border-b border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-status-postponed">
                    جدول مؤقت — محسوب من النتائج المسجلة حتى الآن ويتحدث مع كل نتيجة جديدة، وليس
                    الترتيب النهائي.
                </p>
            ) : null}
            <div className="overflow-x-auto">
                <table className="w-full min-w-[19rem] border-collapse text-start sm:min-w-[24rem]">
                    <caption className="sr-only">{caption}</caption>
                    <thead className="bg-white/5 text-sm text-ink-muted">
                        <tr>
                            <th scope="col" className="w-10 px-3 py-3 text-start font-medium">
                                #
                            </th>
                            <th scope="col" className="px-3 py-3 text-start font-medium">
                                الفريق
                            </th>
                            <th scope="col" className="px-2 py-3 text-center font-medium">
                                لعب
                            </th>
                            <th scope="col" className="px-2 py-3 text-center font-medium">
                                فاز
                            </th>
                            <th scope="col" className="px-2 py-3 text-center font-medium">
                                خسر
                            </th>
                            {hasForfeits ? (
                                <th scope="col" className="px-2 py-3 text-center font-medium">
                                    انسحاب
                                </th>
                            ) : null}
                            <th
                                scope="col"
                                className="hidden px-2 py-3 text-center font-medium lg:table-cell"
                            >
                                الفارق
                            </th>
                            <th
                                scope="col"
                                className="hidden px-2 py-3 text-center font-medium xl:table-cell"
                            >
                                آخر 5
                            </th>
                            <th scope="col" className="px-3 py-3 text-center font-medium">
                                النقاط
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr
                                key={row.teamId}
                                className={`border-t border-white/10 ${
                                    row.teamId === highlightTeamId ? "bg-brand/10" : ""
                                }`}
                            >
                                <td className="font-score px-3 py-3 text-lg text-ink-muted">
                                    <span className="inline-flex items-center gap-1.5">
                                        {row.zone ? (
                                            <span
                                                aria-hidden="true"
                                                className={`size-2 rounded-full ${zoneDotClasses[row.zone]}`}
                                            />
                                        ) : null}
                                        {row.rank}
                                        {row.zone ? (
                                            <span className="sr-only">
                                                ({standingZoneLabels[row.zone]})
                                            </span>
                                        ) : null}
                                    </span>
                                </td>
                                <td className="px-2 py-3 sm:px-3">
                                    <Link
                                        href={routes.team(row.team.slug)}
                                        className="flex min-w-0 items-center gap-3 underline-offset-4 hover:underline"
                                    >
                                        <TeamLogo team={row.team} className="size-7 sm:size-8" />
                                        <span
                                            title={row.team.name}
                                            className="line-clamp-2 break-words font-medium leading-snug"
                                        >
                                            {row.team.name}
                                        </span>
                                    </Link>
                                </td>
                                <td className={numberCell}>{row.played}</td>
                                <td className={numberCell}>{row.won}</td>
                                <td className={numberCell}>{row.lost}</td>
                                {hasForfeits ? (
                                    <td className={numberCell}>{row.forfeits}</td>
                                ) : null}
                                <td className={`${numberCell} hidden lg:table-cell`}>
                                    {/* Forced left to right so the plus or minus sign stays in front of the number */}
                                    <span dir="ltr">{formatDiff(row.scoreDiff)}</span>
                                </td>
                                <td className="hidden px-2 py-3 text-center xl:table-cell">
                                    <FormCell row={row} />
                                </td>
                                <td className={`${numberCell} px-3 font-bold`}>
                                    {row.leaguePoints}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {(group && (group.zones.length > 0 || group.notes.length > 0)) || scoringRules ? (
                <div className="flex flex-col gap-1 border-t border-white/10 px-3 py-2 text-sm text-ink-muted">
                    {group?.zones.map((zone) => (
                        <p
                            key={`${zone.kind}-${zone.fromRank}`}
                            className="flex items-center gap-2"
                        >
                            <span
                                aria-hidden="true"
                                className={`size-2 rounded-full ${zoneDotClasses[zone.kind]}`}
                            />
                            {zone.label ?? standingZoneLabels[zone.kind]}: المركز {zone.fromRank}
                            {zone.toRank !== zone.fromRank ? ` إلى ${zone.toRank}` : ""}
                        </p>
                    ))}
                    {group?.notes.map((note) => (
                        <p key={note}>{note}</p>
                    ))}
                    {scoringRules ? (
                        <p>
                            الترتيب بالنقاط: الفوز بـ{scoringRules.winPoints} والخسارة بـ
                            {scoringRules.lossPoints}
                            {hasForfeits
                                ? `، أما الانسحاب فبـ${scoringRules.forfeitPoints} للفريق المنسحب`
                                : ""}
                            . عشان كده فريق لعب مباريات أكتر ممكن يسبق فريق كسبان مباراة واحدة.
                        </p>
                    ) : null}
                </div>
            ) : null}
        </Card>
    );
}
