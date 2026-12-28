// Dashboard chart aggregations: pure functions over the real dataset and
// the registrations saved on this device. No number is invented here —
// every count is derived from the records passed in, and empty input
// produces empty series so the UI can say so instead of drawing fake bars.

import type { AdminDataset } from "./types";
import { ageBand, countBy, type AcademyRequest } from "./registrations";

export type ChartPoint = { label: string; count: number };

export type MatchMonthPoint = {
    /** "2026-11" */
    month: string;
    total: number;
    finished: number;
    scheduled: number;
    other: number;
};

/** Matches per calendar month (as dated in the data), split by status. */
export function matchesByMonth(dataset: AdminDataset): MatchMonthPoint[] {
    const byMonth = new Map<string, MatchMonthPoint>();
    for (const match of dataset.matches) {
        const month = (match.startsAt ?? "").slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(month)) continue;
        const point =
            byMonth.get(month) ??
            { month, total: 0, finished: 0, scheduled: 0, other: 0 };
        point.total += 1;
        if (match.status === "finished") point.finished += 1;
        else if (match.status === "scheduled") point.scheduled += 1;
        else point.other += 1;
        byMonth.set(month, point);
    }
    return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/** Competitions by governorate; national/international get their own bars. */
export function competitionsByRegion(dataset: AdminDataset): ChartPoint[] {
    const govName = new Map(dataset.governorates.map((g) => [g.id, g.name]));
    return countBy(dataset.competitions, (c) =>
        c.governorateId
            ? (govName.get(c.governorateId) ?? "محافظة غير معروفة")
            : c.scope === "international"
              ? "دولي"
              : "قومي",
    );
}

/** Competitions by age group; seniors (no age group) are one bar. */
export function competitionsByAgeGroup(dataset: AdminDataset): ChartPoint[] {
    return countBy(
        dataset.competitions,
        (c) => c.ageGroup?.label ?? "كبار (رجال/سيدات)",
    );
}

/** Competitions split by gender. */
export function competitionsByGender(dataset: AdminDataset): ChartPoint[] {
    return countBy(dataset.competitions, (c) =>
        c.gender === "female" ? "بنات/سيدات" : "أولاد/رجال",
    );
}

/**
 * Clubs by region: the governorate when known, else the region wording
 * from the source card (e.g. كفر الشيخ, which has no governorate record),
 * else «غير محددة». Batch 5: bucketing by regionLabel alone reported 356
 * «منطقة غير مسجلة» although most of those clubs have a known governorate
 * — the raw 444 clubs without governorateId are 266 after the adapter
 * fills it from the card wording, and 239 have no region at all.
 */
export function clubsByRegion(dataset: AdminDataset, limit = 10): ChartPoint[] {
    const govName = new Map(dataset.governorates.map((g) => [g.id, g.name]));
    return countBy(
        dataset.clubs,
        (c) =>
            (c.governorateId ? govName.get(c.governorateId) : undefined) ??
            c.regionLabel ??
            "غير محددة",
    ).slice(0, limit);
}

/** Teams linked to a club vs still unlinked — the data-cleaning headline. */
export function teamsByClubLink(dataset: AdminDataset): ChartPoint[] {
    const linked = dataset.teams.filter((t) => t.clubId).length;
    return [
        { label: "فرق مربوطة بنادي", count: linked },
        { label: "فرق لسه من غير نادي", count: dataset.teams.length - linked },
    ];
}

/** Clubs with the most teams under them. */
export function topClubsByTeamCount(
    dataset: AdminDataset,
    limit = 10,
): ChartPoint[] {
    const nameById = new Map(dataset.clubs.map((c) => [c.id, c.name]));
    const counts = new Map<string, number>();
    for (const team of dataset.teams) {
        if (!team.clubId) continue;
        counts.set(team.clubId, (counts.get(team.clubId) ?? 0) + 1);
    }
    return [...counts.entries()]
        .map(([clubId, count]) => ({
            label: nameById.get(clubId) || clubId,
            count,
        }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ar"))
        .slice(0, limit);
}

/** Academy registrations by area / age band / level (device-saved records). */
export function registrationsByArea(requests: AcademyRequest[]): ChartPoint[] {
    return countBy(requests, (r) => r.area || "منطقة غير مسجلة");
}

export function registrationsByAgeBand(
    requests: AcademyRequest[],
): ChartPoint[] {
    return countBy(requests, (r) => ageBand(r.age));
}

export function registrationsByLevel(
    requests: AcademyRequest[],
): ChartPoint[] {
    return countBy(requests, (r) => r.level || "مستوى غير مسجل");
}
