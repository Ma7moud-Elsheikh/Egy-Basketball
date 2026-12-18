import type { CompetitionView, Governorate } from "@/types";
import { compareNames } from "./query";
import {
    buildCompetitionView,
    clubs,
    competitionIdsWithContent,
    competitions,
    governorates,
} from "./store";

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

export async function getZones(): Promise<ZoneView[]> {
    return governorates
        .map((governorate) => ({
            governorate,
            competitions: competitions
                .filter(
                    (competition) =>
                        competition.scope === "regional" &&
                        competition.governorateId === governorate.id &&
                        competitionIdsWithContent.has(competition.id),
                )
                .sort((a, b) => compareNames(a.name, b.name))
                .map(buildCompetitionView),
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
