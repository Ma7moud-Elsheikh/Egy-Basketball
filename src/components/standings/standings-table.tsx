import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { TeamLogo } from "@/components/ui/team-logo";
import { standingZoneLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import type { Group, ID, StandingView, StandingZoneKind } from "@/types";

type StandingsTableProps = {
    rows: readonly StandingView[];
    /** Read by screen readers as the table title, for example the group name. */
    caption: string;
    /** Highlights one team, for example on that team's own page. */
    highlightTeamId?: ID;
    /** Zones, provisional flag and notes of the group this table belongs to. */
    group?: Pick<Group, "zones" | "isProvisional" | "notes">;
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

const numberCell = "font-score px-2 py-3 text-center text-lg tabular-nums";

export function StandingsTable({
    rows,
    caption,
    highlightTeamId,
    group,
    className = "",
}: StandingsTableProps) {
    if (rows.length === 0) {
        return <EmptyState className={className} title="لا توجد فرق في هذه المجموعة" />;
    }

    // Before the first game every team has zero stats, so a message is clearer than a table of zeros.
    if (rows.every((row) => row.played === 0)) {
        return (
            <EmptyState
                className={className}
                title="الترتيب سيظهر بعد أول مباراة"
                description="لم تُلعب أي مباراة في هذه المجموعة بعد."
            />
        );
    }

    return (
        <Card variant="solid" className={`overflow-hidden ${className}`}>
            {group?.isProvisional ? (
                <p className="border-b border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-status-postponed">
                    جدول مؤقت
                </p>
            ) : null}
            <div className="overflow-x-auto">
                <table className="w-full min-w-[22rem] border-collapse text-start">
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
                            <th
                                scope="col"
                                className="hidden px-2 py-3 text-center font-medium sm:table-cell"
                            >
                                الفارق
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
                                <td className="max-w-40 px-3 py-3 sm:max-w-none">
                                    <Link
                                        href={routes.team(row.team.slug)}
                                        className="flex min-w-0 items-center gap-3 underline-offset-4 hover:underline"
                                    >
                                        <TeamLogo team={row.team} className="size-8" />
                                        <span className="truncate font-medium">{row.team.name}</span>
                                    </Link>
                                </td>
                                <td className={numberCell}>{row.played}</td>
                                <td className={numberCell}>{row.won}</td>
                                <td className={numberCell}>{row.lost}</td>
                                <td className={`${numberCell} hidden sm:table-cell`}>
                                    {/* Forced left to right so the plus or minus sign stays in front of the number */}
                                    <span dir="ltr">{formatDiff(row.scoreDiff)}</span>
                                </td>
                                <td className={`${numberCell} px-3 font-bold`}>{row.leaguePoints}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {group && (group.zones.length > 0 || group.notes.length > 0) ? (
                <div className="flex flex-col gap-1 border-t border-white/10 px-3 py-2 text-sm text-ink-muted">
                    {group.zones.map((zone) => (
                        <p key={`${zone.kind}-${zone.fromRank}`} className="flex items-center gap-2">
                            <span
                                aria-hidden="true"
                                className={`size-2 rounded-full ${zoneDotClasses[zone.kind]}`}
                            />
                            {zone.label ?? standingZoneLabels[zone.kind]}: المركز {zone.fromRank}
                            {zone.toRank !== zone.fromRank ? ` إلى ${zone.toRank}` : ""}
                        </p>
                    ))}
                    {group.notes.map((note) => (
                        <p key={note}>{note}</p>
                    ))}
                </div>
            ) : null}
        </Card>
    );
}
