import { u14CairoFinalsStats } from "@/data/u14-cairo-finals-stats";

// Player-statistics pages managed from the dashboard. Storage is still
// this browser (localStorage), seeded with the published U14 Cairo
// finals page — and that is a SCHEMA gap, not an oversight: these are
// aggregate season pages (title/slug/competition/season/source, teams
// by name, per-player played/shooting/efficiency totals), while the
// current schema only has match_player_stats, which requires a real
// match_id + team_id foreign key per row and has no played/shooting/
// efficiency columns and no page/team grouping. Forcing aggregate
// pages into it would invent matches and lose data, so it is not done.
// docs/DATABASE_SETUP.md lists the exact tables needed
// (stats_pages / stats_page_teams / stats_page_players). Until they
// exist, dashboard edits show only in this browser (stated in the UI).
// No player photos anywhere.

export const STATS_PAGES_KEY = "egy-stats-pages";

export type StatPlayer = {
    id: string;
    name: string;
    jersey: string;
    played: number;
    minutes: string;
    points: number;
    rebounds: number;
    assists: number;
    steals: number;
    blocks: number;
    /** made/attempts, e.g. "32/80" */
    shooting: string;
    efficiency: number;
};

export type StatTeam = { id: string; name: string; players: StatPlayer[] };

export type StatsPage = {
    id: string;
    slug: string;
    title: string;
    competition: string;
    season: string;
    source: string;
    updatedAt: string;
    teams: StatTeam[];
};

export function seedStatsPages(): StatsPage[] {
    return [
        {
            id: "u14-cairo-finals",
            slug: "u14-cairo-finals",
            title: "إحصائيات نهائيات منطقة القاهرة — ناشئين تحت 14 (26/27)",
            competition: "نهائيات منطقة القاهرة — ناشئين تحت 14",
            season: "2026/2027",
            source:
                "كشف لجنة الإحصاء بالاتحاد المصري لكرة السلة — نهائيات منطقة القاهرة تحت 14 26/27. الأرقام كما وردت في الكشف الرسمي.",
            updatedAt: "22 ديسمبر 2026",
            teams: u14CairoFinalsStats.map((team, ti) => ({
                id: `team-${ti}`,
                // Display spelling only; the imported sheet data is untouched.
                name:
                    team.name === "الاهلي"
                        ? "الأهلي"
                        : team.name === "المصرية الاتصالات"
                          ? "المصرية للاتصالات"
                          : team.name,
                players: team.players.map((p, pi) => ({
                    id: `p-${ti}-${pi}`,
                    name: p.name,
                    jersey: p.jersey,
                    played: Number(p.played) || 0,
                    minutes: p.minutes,
                    points: Number(p.points) || 0,
                    rebounds: Number(p.rebounds) || 0,
                    assists: Number(p.assists) || 0,
                    steals: Number(p.steals) || 0,
                    blocks: Number(p.blocks) || 0,
                    shooting: p.shooting,
                    efficiency: Number(p.efficiency) || 0,
                })),
            })),
        },
    ];
}

export function readStatsPages(): StatsPage[] {
    try {
        const raw = window.localStorage.getItem(STATS_PAGES_KEY);
        if (!raw) return seedStatsPages();
        const parsed: unknown = JSON.parse(raw);
        return Array.isArray(parsed) && parsed.length
            ? (parsed as StatsPage[])
            : seedStatsPages();
    } catch {
        return seedStatsPages();
    }
}

export function saveStatsPages(pages: StatsPage[]) {
    try {
        window.localStorage.setItem(STATS_PAGES_KEY, JSON.stringify(pages));
    } catch {
        // Quota: UI state still updates for this session.
    }
}

export const efficiencyPerGame = (p: StatPlayer) =>
    p.played > 0 ? p.efficiency / p.played : 0;

export function shootingPct(shooting: string): string {
    const [made, attempts] = shooting.split("/").map(Number);
    if (!attempts) return "0.0";
    return ((made / attempts) * 100).toFixed(1);
}

/** Ranked (>=5 games) first by efficiency/game, then the rest. */
export function rankedPlayers(team: StatTeam) {
    const byEff = (a: StatPlayer, b: StatPlayer) =>
        efficiencyPerGame(b) - efficiencyPerGame(a);
    const ranked = team.players.filter((p) => p.played >= 5).sort(byEff);
    const unranked = team.players.filter((p) => p.played < 5).sort(byEff);
    return [
        ...ranked.map((player, i) => ({ player, rank: i + 1 })),
        ...unranked.map((player) => ({ player, rank: null as number | null })),
    ];
}

export function validateStatsPage(page: StatsPage): string | null {
    if (!page.title.trim()) return "عنوان صفحة الإحصائيات مطلوب.";
    if (!/^[a-z0-9-]+$/.test(page.slug))
        return "الرابط المختصر بحروف إنجليزية صغيرة وأرقام وشرطات فقط.";
    for (const team of page.teams) {
        if (!team.name.trim()) return "اسم كل فريق مطلوب.";
        for (const p of team.players) {
            if (!p.name.trim()) return `اسم اللاعب مطلوب في فريق ${team.name}.`;
            if (p.played < 0 || p.points < 0)
                return `أرقام ${p.name} لا يمكن أن تكون سالبة.`;
            if (p.shooting && !/^\d+\/\d+$/.test(p.shooting.trim()))
                return `تسجيل ${p.name} بصيغة ناجح/محاولات مثل 32/80.`;
        }
    }
    return null;
}
