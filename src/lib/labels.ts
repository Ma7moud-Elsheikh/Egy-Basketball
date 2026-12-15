import type { CoachRole, CourtType, Gender, MatchStatus, PlayerPosition } from "@/types";

// Arabic UI labels for domain enums. Basketball terminology is a placeholder
// until the client confirms the preferred terms.

export const matchStatusLabels: Record<MatchStatus, string> = {
    scheduled: "قادمة",
    live: "مباشر",
    finished: "منتهية",
    postponed: "مؤجلة",
    cancelled: "ملغاة",
};

// Class names are written out in full so Tailwind can detect them.
export const matchStatusClasses: Record<MatchStatus, string> = {
    scheduled: "bg-status-scheduled-surface text-status-scheduled",
    live: "bg-status-live-surface text-status-live",
    finished: "bg-status-finished-surface text-status-finished",
    postponed: "bg-status-postponed-surface text-status-postponed",
    cancelled: "bg-status-cancelled-surface text-status-cancelled",
};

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
