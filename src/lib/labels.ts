import { normalizeSearchText } from "@/lib/text";
import type {
    CompetitionScope,
    CoachRole,
    CourtType,
    Gender,
    MatchStatus,
    PlayerPosition,
    StageType,
    StandingZoneKind,
    TieBreaker,
} from "@/types";

// Arabic UI labels for domain enums. Basketball terminology is a placeholder
// until the client confirms the preferred terms.

export const matchStatusLabels: Record<MatchStatus, string> = {
    scheduled: "قادمة",
    live: "مباشر",
    finished: "منتهية",
    postponed: "مؤجلة",
    cancelled: "ملغاة",
    forfeit: "انسحاب",
    awarded: "فوز بقرار",
    appeal_pending: "قيد الاستئناف",
};

// Class names are written out in full so Tailwind can detect them.
export const matchStatusClasses: Record<MatchStatus, string> = {
    scheduled: "bg-status-scheduled-surface text-status-scheduled",
    live: "bg-status-live-surface text-status-live",
    finished: "bg-status-finished-surface text-status-finished",
    postponed: "bg-status-postponed-surface text-status-postponed",
    cancelled: "bg-status-cancelled-surface text-status-cancelled",
    forfeit: "bg-status-cancelled-surface text-status-cancelled",
    awarded: "bg-status-finished-surface text-status-finished",
    appeal_pending: "bg-status-postponed-surface text-status-postponed",
};

export const competitionScopeLabels: Record<CompetitionScope, string> = {
    regional: "منطقة",
    national: "على مستوى الجمهورية",
    international: "دولية",
};

export const stageTypeLabels: Record<StageType, string> = {
    league: "دوري",
    group_stage: "دور مجموعات",
    knockout: "خروج المغلوب",
    placement: "تحديد مراكز",
    two_legged: "ذهاب وعودة",
    deciding_match: "مباراة فاصلة",
};

export const standingZoneLabels: Record<StandingZoneKind, string> = {
    champion: "البطل",
    promotion: "صعود",
    playoff: "بلاي أوف",
    relegation: "هبوط",
};

export const tieBreakerLabels: Record<TieBreaker, string> = {
    league_points: "النقاط",
    head_to_head: "المواجهات المباشرة",
    wins: "عدد مرات الفوز",
    score_diff: "فارق النقاط المسجلة",
    scored: "النقاط المسجلة",
    name: "الاسم",
};

/** Age label of a competition: the age group, or "كبار" for senior competitions. */
export function getAgeGroupLabel(ageGroup: { label: string } | null): string {
    return ageGroup?.label ?? "كبار";
}

export const positionLabels: Record<PlayerPosition, string> = {
    point_guard: "صانع ألعاب",
    shooting_guard: "مدافع مسدد",
    small_forward: "جناح صغير",
    power_forward: "جناح قوي",
    center: "لاعب ارتكاز",
};

export const coachRoleLabels: Record<CoachRole, string> = {
    head: "مدرب رئيسي",
    assistant: "مدرب مساعد",
};

export const genderLabels: Record<Gender, string> = {
    female: "بنات",
    male: "بنين",
};

/** Gender label in context: seniors are رجال/سيدات, youth are بنين/بنات. */
export function getGenderLabel(gender: Gender, ageGroup: { label: string } | null): string {
    if (ageGroup) return genderLabels[gender];
    return gender === "male" ? "رجال" : "سيدات";
}

export const courtTypeLabels: Record<CourtType, string> = {
    indoor: "صالة مغلقة",
    outdoor: "ملعب مفتوح",
};

const QUARTER_LABELS = ["الربع الأول", "الربع الثاني", "الربع الثالث", "الربع الرابع"];

/** Label of the current period: quarters 1-4, then overtime. */
export function getPeriodLabel(period: number | null): string {
    if (period === null || period < 1) return "";
    if (period <= QUARTER_LABELS.length) return QUARTER_LABELS[period - 1];
    const overtimeNumber = period - QUARTER_LABELS.length;
    return overtimeNumber === 1 ? "وقت إضافي" : `وقت إضافي ${overtimeNumber}`;
}

/** Fact chips of a competition: age group (or seniors), gender, governorate or scope. */
export function getCompetitionFactLabels(competition: {
    ageGroup: { label: string } | null;
    gender: Gender;
    scope: CompetitionScope;
    governorate: { name: string } | null;
}): string[] {
    return [
        getAgeGroupLabel(competition.ageGroup),
        getGenderLabel(competition.gender, competition.ageGroup),
        competition.governorate?.name ?? competitionScopeLabels[competition.scope],
    ];
}

/**
 * Competition filter options (phase 4): de-duplication is by identity,
 * never by name alone. The key carries id + gender + age group +
 * governorate/scope, so a dashboard competition that shares its name (and
 * even its season) with an imported one stays selectable instead of
 * being swallowed by the older record. When names collide, the label is
 * told apart by season, then gender/age/governorate, then a short id
 * suffix as a last resort. Data records are untouched.
 */
export type CompetitionFilterOptionInput = {
    id: string;
    name: string;
    seasonLabel: string | null;
    gender?: Gender;
    scope?: CompetitionScope;
    ageGroup?: { code: string; label: string } | null;
    governorate?: { id: string; name: string } | null;
};

export function competitionFilterOptions(
    competitions: readonly CompetitionFilterOptionInput[],
): { value: string; label: string }[] {
    const nameKey = (name: string): string =>
        normalizeSearchText(name)
            .replace(/[^\p{L}\p{N}\s]/gu, " ")
            .replace(/\s+/g, " ")
            .trim();
    const identityKey = (item: CompetitionFilterOptionInput): string =>
        [
            item.id,
            item.gender ?? "",
            item.ageGroup?.code ?? "",
            item.governorate?.id ?? item.scope ?? "",
        ].join("|");
    const nameCounts = new Map<string, number>();
    for (const item of competitions) {
        const key = nameKey(item.name);
        nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
    }

    const seenIdentities = new Set<string>();
    const usedLabels = new Set<string>();
    const options: { value: string; label: string }[] = [];
    for (const item of competitions) {
        const identity = identityKey(item);
        if (seenIdentities.has(identity)) continue;
        seenIdentities.add(identity);

        let label = item.name;
        if ((nameCounts.get(nameKey(item.name)) ?? 0) > 1) {
            const distinguishers = [
                item.seasonLabel,
                item.gender ? getGenderLabel(item.gender, item.ageGroup ?? null) : null,
                item.ageGroup?.label ?? null,
                item.governorate?.name ?? (item.scope ? competitionScopeLabels[item.scope] : null),
            ].filter((part): part is string => Boolean(part));
            // Season always joins a colliding name; further distinguishers
            // are added until the label is unique among options.
            for (const [index, part] of distinguishers.entries()) {
                if (index > 0 && !usedLabels.has(nameKey(label))) break;
                if (!label.includes(part)) label = `${label} — ${part}`;
            }
            if (usedLabels.has(nameKey(label))) {
                label = `${label} — ${item.id.slice(-6)}`;
            }
        }
        usedLabels.add(nameKey(label));
        options.push({ value: item.id, label });
    }
    return options;
}
