import { MatchCard } from "@/components/matches/match-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { StatGrid, type Stat } from "@/components/ui/stat-grid";
import { getTeamStats } from "@/lib/data";
import type { ID } from "@/types";

const formatDiff = (value: number): string => (value > 0 ? `+${value}` : String(value));

/**
 * Derived team statistics across every competition, computed only from
 * counted results in the dataset. Renders nothing before the first game.
 */
export async function TeamStatsSection({ teamId }: { teamId: ID }) {
    const stats = await getTeamStats(teamId);
    if (stats.played === 0) return null;

    const streakLabel = stats.streak
        ? `${stats.streak.type === "win" ? "فاز" : "خسر"} ${stats.streak.count} على التوالي`
        : "-";

    const items: Stat[] = [
        { label: "لعب", value: stats.played, hint: "كل البطولات" },
        { label: "فاز", value: stats.won },
        { label: "خسر", value: stats.lost },
        {
            label: "نسبة الفوز",
            value: stats.winPercentage !== null ? `${stats.winPercentage}%` : "-",
        },
        { label: "متوسط التسجيل", value: stats.averageScored ?? "-" },
        { label: "متوسط الاستقبال", value: stats.averageConceded ?? "-" },
        {
            label: "فارق النقاط",
            value: <span dir="ltr">{formatDiff(stats.scoreDiff)}</span>,
        },
        { label: "السلسلة الحالية", value: streakLabel },
        {
            label: "على أرضه",
            value: `${stats.home.won} فوز · ${stats.home.lost} خسارة`,
            hint: `${stats.home.played} مباراة`,
        },
        {
            label: "خارج أرضه",
            value: `${stats.away.won} فوز · ${stats.away.lost} خسارة`,
            hint: `${stats.away.played} مباراة`,
        },
    ];

    return (
        <section aria-labelledby="team-stats-title">
            <SectionHeading id="team-stats-title" title="إحصائيات الفريق" />
            <p className="mt-1 text-sm text-ink-muted">
                محسوبة من النتائج المسجلة في كل البطولات.
            </p>
            <div className="mt-4">
                <StatGrid stats={items} />
            </div>
            {stats.biggestWin ? (
                <div className="mt-6 max-w-xl">
                    <h3 className="mb-3 font-bold">
                        أكبر فوز (بفارق {stats.biggestWin.margin} نقطة)
                    </h3>
                    <MatchCard match={stats.biggestWin.match} />
                </div>
            ) : null}
        </section>
    );
}
