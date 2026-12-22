import { normalizeSearchText } from "@/lib/text";
import type { ClubView, TeamView } from "@/types";

/**
 * Display/search de-duplication ONLY (2026-12-22 live review: the same club
 * showing twice, e.g. "6 أكتوبر", and a wall of identical "الأهلي" rows).
 *
 * Limits, on purpose:
 * - Nothing is merged in the data. Every source record keeps its own page
 *   (reachable by URL and listed in the sitemap); only list/search cards
 *   that would render indistinguishable are shown once.
 * - Records that differ in anything a visitor can be told apart by — city,
 *   governorate, region, English/branch name for clubs; competition
 *   context or squad for teams — are NEVER collapsed, even when the Arabic
 *   name is identical. Whether two such records are really one club (the
 *   identity-merge candidates in the source) is a client/data decision,
 *   not something display code may guess.
 * - The representative card is the record with the most linked teams
 *   (clubs), so the surviving card leads to the richest page.
 */

const part = (value: string | null | undefined): string => normalizeSearchText(value ?? "");

/** What tells one club card apart from another in lists and search. */
export function clubDisplayKey(
    club: Pick<ClubView, "name" | "nameEn" | "city" | "regionLabel" | "governorate">,
): string {
    return [
        part(club.name),
        part(club.nameEn),
        part(club.city),
        part(club.regionLabel),
        part(club.governorate?.name),
    ].join("|");
}

/**
 * What tells one team card apart from another. The "(+N بطولة أخرى)" tail
 * of the context label is dropped from the key: two records of the same
 * squad in the same headline competition are one card, not two cards that
 * differ only by that counter.
 */
export function teamDisplayKey(
    team: Pick<TeamView, "name" | "squadLabel" | "contextLabel" | "club">,
): string {
    const context = (team.contextLabel ?? "").replace(/\s*\(\+\d+ بطولة أخرى\)\s*$/, "");
    return [part(team.name), part(team.squadLabel), part(context), part(team.club?.name)].join("|");
}

/**
 * Keeps the first position of each key; `prefer` may swap in a later item
 * for the same key (used to keep the club record with the most teams).
 */
export function dedupeByKey<T>(
    items: readonly T[],
    key: (item: T) => string,
    prefer?: (current: T, candidate: T) => boolean,
): T[] {
    const indexByKey = new Map<string, number>();
    const result: T[] = [];

    for (const item of items) {
        const itemKey = key(item);
        const existingIndex = indexByKey.get(itemKey);
        if (existingIndex === undefined) {
            indexByKey.set(itemKey, result.length);
            result.push(item);
        } else if (prefer && prefer(result[existingIndex], item)) {
            result[existingIndex] = item;
        }
    }

    return result;
}

export function dedupeClubs(clubs: readonly ClubView[]): ClubView[] {
    return dedupeByKey(
        clubs,
        clubDisplayKey,
        (current, candidate) =>
            candidate.teams.length > current.teams.length ||
            (candidate.teams.length === current.teams.length &&
                (candidate.declaredTeamCount ?? 0) > (current.declaredTeamCount ?? 0)),
    );
}

export function dedupeTeams(teams: readonly TeamView[]): TeamView[] {
    return dedupeByKey(teams, teamDisplayKey);
}
