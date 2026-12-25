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
export function getGenderLabel(
    gender: Gender,
    ageGroup: { label: string } | null,
): string {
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
 * Competition filter options without indistinguishable duplicates
 * (2026-12-23 review: the Cairo U18/U20 finals option appeared twice).
 * Same-named records are told apart by season; a remaining exact
 * name+season duplicate is shown once. Data records are untouched.
 */
export function competitionFilterOptions(
    competitions: readonly { id: string; name: string; seasonLabel: string | null }[],
): { value: string; label: string }[] {
    const nameCounts = new Map<string, number>();
    for (const item of competitions) {
        nameCounts.set(item.name, (nameCounts.get(item.name) ?? 0) + 1);
    }
    const seen = new Set<string>();
    const options: { value: string; label: string }[] = [];
    for (const item of competitions) {
        const label =
            (nameCounts.get(item.name) ?? 0) > 1 && item.seasonLabel
                ? `${item.name} — ${item.seasonLabel}`
                : item.name;
        if (seen.has(label)) continue;
        seen.add(label);
        options.push({ value: item.id, label });
    }
    return options;
}
