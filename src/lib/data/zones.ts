import type { CompetitionView, Governorate } from "@/types";
import { compareNames } from "./query";
import { getStore } from "./store";

// The client's site has a zones (مناطق) section. Everything here is derived
// from data already imported: regional competitions grouped by their
// governorate, plus the clubs whose source card named that region. No zone
// contact, official or venue is invented — those need client data.

export type ZoneView = {
    governorate: Governorate;
    /** Regional competitions of this governorate that have teams/matches. */
    competitions: CompetitionView[];
    /** Clubs recorded in this governorate (source card region or field). */
    clubsCount: number;
};

/** Recorded clubs whose region is not known yet (shown honestly on /zones). */
export async function getUnknownRegionClubsCount(): Promise<number> {
    const { clubs } = await getStore();
    return clubs.filter((club) => club.nameIsRecorded && !club.governorateId).length;
}

export async function getZones(): Promise<ZoneView[]> {
    const { buildCompetitionView, clubs, competitionIdsWithContent, competitions, governorates } =
        await getStore();
    return governorates
        .map((governorate) => ({
            governorate,
            // Same-name records (site competition + client-file seasons)
            // show once per zone, current season first — display only,
            // no record is merged (2026-12-23 review: duplicated Cairo line).
            competitions: dedupeZoneCompetitions(
                competitions
                    .filter(
                        (competition) =>
                            competition.scope === "regional" &&
                            competition.governorateId === governorate.id &&
                            competitionIdsWithContent.has(competition.id),
                    )
                    .sort((a, b) => compareNames(a.name, b.name))
                    .map(buildCompetitionView),
            ),
            clubsCount: clubs.filter(
                (club) => club.nameIsRecorded && club.governorateId === governorate.id,
            ).length,
        }))
        .filter((zone) => zone.competitions.length > 0 || zone.clubsCount > 0)
        .sort(
            (a, b) =>
                b.competitions.length - a.competitions.length ||
                compareNames(a.governorate.name, b.governorate.name),
        );
}

/** One card per competition name in a zone; newest season represents it. */
function dedupeZoneCompetitions(items: CompetitionView[]): CompetitionView[] {
    const byName = new Map<string, CompetitionView>();
    for (const item of items) {
        const current = byName.get(item.name);
        if (!current || (item.seasonLabel ?? "") > (current.seasonLabel ?? "")) {
            byName.set(item.name, item);
        }
    }
    return [...byName.values()].sort((a, b) => compareNames(a.name, b.name));
}
