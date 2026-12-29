import { normalizeSearchText } from "@/lib/text";
import type { ClubView, TeamView, VenueView } from "@/types";

/**
 * Display/search de-duplication ONLY (2026-12-22/23 live reviews: the same
 * club showing twice, e.g. "6 أكتوبر", and "الأهلي" repeated with 0 teams).
 *
 * Limits, on purpose:
 * - Nothing is merged in the data. Every source record keeps its own page
 *   (reachable by URL and listed in the sitemap); only list/search cards
 *   with the same display name are shown once (Mahmoud's order 2026-12-23:
 *   display-merge same-name records without guessing identity in the data).
 *   Whether two same-named records are really one club stays a client/data
 *   decision — the data records are untouched.
 * - Teams still keep competition context/squad in their key, so different
 *   squads of one club never collapse into one card.
 * - The representative club card is the record with the most linked teams,
 *   so the surviving card leads to the richest page and a 0-team duplicate
 *   never represents the club.
 */

const part = (value: string | null | undefined): string => normalizeSearchText(value ?? "");

/**
 * Same display name = one club card in lists and search. Spelling variants
 * of the same name are one card too (2026-12-25 live review: "الأهلي" in two
 * spellings with different team counts): normalizeSearchText already folds
 * alef/ta-marbuta variants, and a leading "نادي"/"النادي" or stray
 * punctuation does not make a different club ("نادي الصيد" = "الصيد",
 * "نادي دسوق" = "دسوق", "نادي المنصورة" = "المنصورة" in the real data).
 * Display only — records are never merged in the data.
 */
export function clubDisplayKey(club: Pick<ClubView, "name">): string {
    const normalized = part(club.name).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    const withoutPrefix = normalized.replace(/^(النادي|نادي)\s+/, "");
    return withoutPrefix || normalized;
}

/**
 * What tells one team card apart from another. The "(+N بطولة أخرى)" tail
 * of the context label is dropped from the key: two records of the same
 * squad in the same headline competition are one card, not two cards that
 * differ only by that counter. The linked club is deliberately NOT part of
 * the key (2026-12-25): the same squad appears once linked to its club and
 * once with no club at all (e.g. two "الأهلي · الدوري الممتاز سيدات" search
 * suggestions), and the card does not show a club name that repeats the
 * team name, so those two rows read as exact duplicates.
 */
export function teamDisplayKey(
    team: Pick<TeamView, "name" | "squadLabel" | "contextLabel" | "club">,
): string {
    const context = (team.contextLabel ?? "").replace(/\s*\(\+\d+ بطولة أخرى\)\s*$/, "");
    return [part(team.name), part(team.squadLabel), part(context)].join("|");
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

/**
 * Venue display key: «السكة الحديد» / «السكة الحديد (ب)» / a copy with
 * table junk appended («السكة الحديد رئيس جلنة املسابقات») are one
 * card in lists and one filter option (2026-12-29 live test). Display
 * only — every record keeps its own page; identity stays unmerged.
 */
export function venueDisplayKey(name: string): string {
    const cleaned = name
        .replace(/\([^)]*\)/g, " ")
        .replace(/\s+رئيس\s+.*$/, "")
        .replace(/\s+/g, " ")
        .trim();
    return normalizeSearchText(cleaned);
}

export function dedupeVenues(venues: readonly VenueView[]): VenueView[] {
    const seen = new Set<string>();
    return venues.filter((venue) => {
        const key = venueDisplayKey(venue.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}
