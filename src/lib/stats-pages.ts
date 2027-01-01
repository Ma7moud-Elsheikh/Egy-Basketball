import { u14CairoFinalsStats } from "@/data/u14-cairo-finals-stats";

// Player-statistics pages managed from the dashboard, stored in Neon
// (stats_pages / stats_page_teams / stats_page_players, see
// lib/server/content.ts) and published to every visitor; localStorage
// is only the fallback when the database/tables are unavailable, and
// the seed below is only the no-database demo. No player photos.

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
            source: "كشف لجنة الإحصاء بالاتحاد المصري لكرة السلة — نهائيات منطقة القاهرة تحت 14 26/27. الأرقام كما وردت في الكشف الرسمي.",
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
        // An explicitly saved empty list means "all deleted": honour
        // it instead of resurrecting the seed. Corrupt data also
        // resolves to empty, never back to published minors' names.
        return Array.isArray(parsed) ? normalizeStatsPages(parsed as StatsPage[]) : [];
    } catch {
        return [];
    }
}

export function saveStatsPages(pages: StatsPage[]) {
    try {
        window.localStorage.setItem(STATS_PAGES_KEY, JSON.stringify(pages));
    } catch {
        // Quota: UI state still updates for this session.
    }
}

/**
 * The bare id inside a stored row id. Team/player rows are keyed
 * "<pageId>:<teamId>" / "<pageId>:<teamId>:<playerId>" in the
 * database, but reads used to hand those composite ids back to the
 * dashboard as if they were the team/player ids, so every save
 * composed them again — ids grew each round-trip until they passed
 * the 100-char validation limit and EVERY save was refused with a
 * misleading message while the local preview kept showing the new
 * values (the EF mismatch). Normalizing to the last segment on read
 * repairs already-bloated data in place: the next save writes clean
 * composite row ids and soft-deletes the bloated rows.
 */
export function normalizeStatsId(id: string): string {
    const trimmed = id.trim();
    const last = trimmed.split(":").pop() ?? "";
    return last.trim() || trimmed;
}

/** Database row id for a team, composing only normalized parts. */
export function statsTeamRowId(pageId: string, teamId: string): string {
    return `${pageId}:${normalizeStatsId(teamId)}`;
}

/** Database row id for a player, composing only normalized parts. */
export function statsPlayerRowId(pageId: string, teamId: string, playerId: string): string {
    return `${pageId}:${normalizeStatsId(teamId)}:${normalizeStatsId(playerId)}`;
}

/**
 * Team/player ids reduced to their bare form. Defensive about shape:
 * anything malformed passes through untouched so validateStatsPages
 * can refuse it with its usual message.
 */
export function normalizeStatsPages(pages: StatsPage[]): StatsPage[] {
    if (!Array.isArray(pages)) return pages;
    return pages.map((page) => {
        if (!page || typeof page !== "object" || !Array.isArray(page.teams)) return page;
        return {
            ...page,
            teams: page.teams.map((team) => {
                if (!team || typeof team !== "object") return team;
                return {
                    ...team,
                    id: typeof team.id === "string" ? normalizeStatsId(team.id) : team.id,
                    players: Array.isArray(team.players)
                        ? team.players.map((player) =>
                              player && typeof player === "object" && typeof player.id === "string"
                                  ? { ...player, id: normalizeStatsId(player.id) }
                                  : player,
                          )
                        : team.players,
                };
            }),
        };
    });
}

export const efficiencyPerGame = (p: StatPlayer) => (p.played > 0 ? p.efficiency / p.played : 0);

export function shootingPct(shooting: string): string {
    const [made, attempts] = shooting.split("/").map(Number);
    if (!attempts) return "0.0";
    return ((made / attempts) * 100).toFixed(1);
}

/** Ranked (>=5 games) first by efficiency/game, then the rest. */
export function rankedPlayers(team: StatTeam) {
    const byEff = (a: StatPlayer, b: StatPlayer) => efficiencyPerGame(b) - efficiencyPerGame(a);
    const ranked = team.players.filter((p) => p.played >= 5).sort(byEff);
    const unranked = team.players.filter((p) => p.played < 5).sort(byEff);
    return [
        ...ranked.map((player, i) => ({ player, rank: i + 1 })),
        ...unranked.map((player) => ({ player, rank: null as number | null })),
    ];
}

// Full structural validation (Stage 3, 2026-12-31). The old check
// trusted the shape: a hand-made request could store negative or
// absurd numbers, megabyte strings, duplicate ids/slugs, or made >
// attempts shooting, and the public page would render it as-is. This
// runs in the dashboard form AND again on the server for every save.
export const MAX_STATS_PAGES = 50;
export const MAX_STATS_TEAMS_PER_PAGE = 100;
export const MAX_STATS_PLAYERS_PER_TEAM = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textWithin(value: unknown, max: number): value is string {
    return typeof value === "string" && value.length <= max;
}

function countWithin(value: unknown, max: number): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

export function validateStatsPage(page: StatsPage): string | null {
    if (!isRecord(page)) return "بيانات صفحة الإحصائيات غير صالحة.";
    if (!textWithin(page.id, 100) || !page.id.trim()) return "معرّف صفحة الإحصائيات مطلوب.";
    if (!textWithin(page.title, 300) || !page.title.trim())
        return "عنوان صفحة الإحصائيات مطلوب (300 حرف كحد أقصى).";
    if (!textWithin(page.slug, 100) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page.slug))
        return "الرابط المختصر بحروف إنجليزية صغيرة وأرقام وشرطات فقط.";
    for (const [label, value, max] of [
        ["البطولة", page.competition, 300],
        ["الموسم", page.season, 100],
        ["المصدر", page.source, 1000],
        ["تاريخ التحديث", page.updatedAt, 100],
    ] as const) {
        if (!textWithin(value ?? "", max)) return `«${label}» طويل جدًا أو غير صالح.`;
    }
    if (!Array.isArray(page.teams) || page.teams.length > MAX_STATS_TEAMS_PER_PAGE)
        return `فرق صفحة الإحصائيات أكثر من الحد المسموح (${MAX_STATS_TEAMS_PER_PAGE}).`;
    const teamIds = new Set<string>();
    for (const team of page.teams) {
        if (!isRecord(team)) return "بيانات فريق في الإحصائيات غير صالحة.";
        if (!textWithin(team.id, 100) || !team.id.trim()) return "معرّف كل فريق مطلوب.";
        if (teamIds.has(team.id)) return "فيه فريق مكرر بنفس المعرّف في صفحة الإحصائيات.";
        teamIds.add(team.id);
        if (!textWithin(team.name, 200) || !team.name.trim()) return "اسم كل فريق مطلوب.";
        if (!Array.isArray(team.players) || team.players.length > MAX_STATS_PLAYERS_PER_TEAM)
            return `لاعبو فريق ${team.name} أكثر من الحد المسموح (${MAX_STATS_PLAYERS_PER_TEAM}).`;
        const playerIds = new Set<string>();
        for (const p of team.players) {
            if (!isRecord(p)) return `بيانات لاعب في فريق ${team.name} غير صالحة.`;
            if (!textWithin(p.id, 100) || !p.id.trim())
                return `معرّف كل لاعب مطلوب في فريق ${team.name}.`;
            if (playerIds.has(p.id)) return `فيه لاعب مكرر بنفس المعرّف في فريق ${team.name}.`;
            playerIds.add(p.id);
            if (!textWithin(p.name, 200) || !p.name.trim())
                return `اسم اللاعب مطلوب في فريق ${team.name}.`;
            if (!textWithin(p.jersey ?? "", 20)) return `رقم قميص ${p.name} غير صالح.`;
            for (const [label, value, max] of [
                ["المباريات", p.played, 1000],
                ["النقاط", p.points, 100_000],
                ["المتابعات", p.rebounds, 100_000],
                ["التمريرات الحاسمة", p.assists, 100_000],
                ["السرقات", p.steals, 100_000],
                ["الصدات", p.blocks, 100_000],
            ] as const) {
                if (!countWithin(value, max))
                    return `${label} عند ${p.name} لازم تكون عددًا صحيحًا بين 0 و${max}.`;
            }
            if (
                typeof p.efficiency !== "number" ||
                !Number.isFinite(p.efficiency) ||
                p.efficiency < -10_000 ||
                p.efficiency > 100_000
            )
                return `كفاءة ${p.name} غير منطقية.`;
            if (
                !textWithin(p.minutes ?? "", 20) ||
                (p.minutes && !/^\d{1,4}(:[0-5]\d)?$/.test(p.minutes.trim()))
            )
                return `دقائق ${p.name} بصيغة دقائق:ثوانٍ مثل 24:30.`;
            if (!textWithin(p.shooting ?? "", 20))
                return `تسجيل ${p.name} بصيغة ناجح/محاولات مثل 32/80.`;
            if (p.shooting) {
                const match = /^(\d+)\/(\d+)$/.exec(p.shooting.trim());
                if (!match) return `تسجيل ${p.name} بصيغة ناجح/محاولات مثل 32/80.`;
                if (Number(match[1]) > Number(match[2]))
                    return `تسجيل ${p.name}: الناجح لا يمكن أن يزيد عن المحاولات.`;
            }
        }
    }
    return null;
}

/** Whole-set validation for a dashboard save (count + unique slugs/ids). */
export function validateStatsPages(pages: unknown): string | null {
    if (!Array.isArray(pages)) return "بيانات إحصائيات غير صالحة.";
    if (pages.length > MAX_STATS_PAGES)
        return `صفحات الإحصائيات أكثر من الحد المسموح (${MAX_STATS_PAGES}).`;
    const slugs = new Set<string>();
    const ids = new Set<string>();
    for (const page of pages as StatsPage[]) {
        const problem = validateStatsPage(page);
        if (problem) return problem;
        if (slugs.has(page.slug)) return "فيه رابط مختصر مكرر بين صفحات الإحصائيات.";
        if (ids.has(page.id)) return "فيه صفحة إحصائيات مكررة بنفس المعرّف.";
        slugs.add(page.slug);
        ids.add(page.id);
    }
    return null;
}
