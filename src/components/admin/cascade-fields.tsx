"use client";

import type { AdminDataset } from "@/lib/admin/types";
import {
    groupsOfStage,
    seasonsOfCompetition,
    stagesOfSeason,
} from "./helpers";
import { SelectField } from "./ui";

// Competition -> season -> stage -> group cascade selects, shared by the
// competition forms and the participations filter. Changing a parent
// clears everything below it; picking a competition preselects its
// current season.

export type CascadeValue = {
    competitionId: string;
    seasonId: string;
    stageId: string;
    groupId: string;
};

export const emptyCascade: CascadeValue = {
    competitionId: "",
    seasonId: "",
    stageId: "",
    groupId: "",
};

export function CascadeFields({
    dataset,
    value,
    onChange,
    depth = "group",
    errors,
}: {
    dataset: AdminDataset;
    value: CascadeValue;
    onChange: (next: CascadeValue) => void;
    /** Deepest select to show. */
    depth?: "season" | "stage" | "group";
    errors?: Partial<Record<keyof CascadeValue, string>>;
}) {
    const seasons = value.competitionId
        ? seasonsOfCompetition(dataset, value.competitionId)
        : [];
    const stages = value.seasonId ? stagesOfSeason(dataset, value.seasonId) : [];
    const groups = value.stageId ? groupsOfStage(dataset, value.stageId) : [];

    return (
        <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
                label="البطولة"
                value={value.competitionId}
                placeholder="اختر البطولة"
                error={errors?.competitionId}
                options={dataset.competitions.map((competition) => ({
                    value: competition.id,
                    label: competition.name,
                }))}
                onChange={(competitionId) => {
                    const nextSeasons = seasonsOfCompetition(
                        dataset,
                        competitionId,
                    );
                    const season =
                        nextSeasons.find((item) => item.isCurrent) ??
                        nextSeasons[0];
                    onChange({
                        competitionId,
                        seasonId: season?.id ?? "",
                        stageId: "",
                        groupId: "",
                    });
                }}
            />
            <SelectField
                label="الموسم"
                value={value.seasonId}
                placeholder="اختر الموسم"
                disabled={!value.competitionId}
                error={errors?.seasonId}
                options={seasons.map((season) => ({
                    value: season.id,
                    label: season.isCurrent
                        ? `${season.label} (الحالي)`
                        : season.label,
                }))}
                onChange={(seasonId) =>
                    onChange({ ...value, seasonId, stageId: "", groupId: "" })
                }
            />
            {depth !== "season" ? (
                <SelectField
                    label="المرحلة"
                    value={value.stageId}
                    placeholder="اختر المرحلة"
                    disabled={!value.seasonId}
                    error={errors?.stageId}
                    options={stages.map((stage) => ({
                        value: stage.id,
                        label: stage.name,
                    }))}
                    onChange={(stageId) =>
                        onChange({ ...value, stageId, groupId: "" })
                    }
                />
            ) : null}
            {depth === "group" ? (
                <SelectField
                    label="المجموعة"
                    value={value.groupId}
                    placeholder="اختر المجموعة"
                    disabled={!value.stageId}
                    error={errors?.groupId}
                    options={groups.map((group) => ({
                        value: group.id,
                        label: group.name,
                    }))}
                    onChange={(groupId) => onChange({ ...value, groupId })}
                />
            ) : null}
        </div>
    );
}
