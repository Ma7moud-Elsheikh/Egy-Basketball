import { StandingsTable } from "@/components/standings/standings-table";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { getStandings } from "@/lib/data";
import type { ID, StageView, StandingView } from "@/types";

type CompetitionStandingsProps = {
    competitionName: string;
    stages: readonly StageView[];
};

// Standings of every stage that has a table. Knockout stages have no
// standings table, but their group notes still show under the stage title
// (phase 4), as do notes of groups without teams. Every stage keeps its
// title, a single group keeps its own title too, and a stage with several
// groups gets one tab per group.
export async function CompetitionStandings({ competitionName, stages }: CompetitionStandingsProps) {
    const standingStages = stages
        .filter((stage) => stage.type !== "knockout")
        .map((stage) => ({
            ...stage,
            groups: stage.groups.filter((group) => group.teams.length > 0),
        }))
        .filter((stage) => stage.groups.length > 0);

    // Two imported stages can describe the SAME group twice with team
    // name variants (Alexandria first division men, 2026-12-29: «الترام»
    // vs «الترام السكندري», two near-identical tables). Display only:
    // when two stages hold the same team set, keep the one whose
    // standings show more played matches; records are not merged.
    const teamSetKey = (stage: (typeof standingStages)[number]) =>
        stage.groups
            .flatMap((group) =>
                group.teams.map((team) => team.name.replace(/\s+السكندري$/, "").trim()),
            )
            .sort()
            .join("|");
    const allGroups = standingStages.flatMap((stage) => stage.groups);
    const results = await Promise.all(allGroups.map((group) => getStandings(group.id)));
    const standingsByGroup = new Map<ID, StandingView[]>(
        allGroups.map((group, index) => [group.id, results[index]]),
    );
    const playedOf = (stage: (typeof standingStages)[number]) =>
        stage.groups.reduce(
            (sum, group) =>
                sum +
                (standingsByGroup.get(group.id) ?? []).reduce((rows, row) => rows + row.played, 0),
            0,
        );
    const dedupedStages: typeof standingStages = [];
    for (const stage of standingStages) {
        const key = teamSetKey(stage);
        const existingIndex = dedupedStages.findIndex((item) => teamSetKey(item) === key);
        if (existingIndex === -1) dedupedStages.push(stage);
        else if (playedOf(stage) > playedOf(dedupedStages[existingIndex])) {
            dedupedStages[existingIndex] = stage;
        }
    }
    const visibleStages = dedupedStages;

    // Notes of groups that get no table panel here — knockout stages,
    // groups without teams, and stages dropped by the duplicate-table
    // rule above — render under their stage title instead of vanishing
    // with the standings filter. Notes already shown inside a table are
    // not repeated.
    const displayedGroupIds = new Set(
        visibleStages.flatMap((stage) => stage.groups.map((g) => g.id)),
    );
    const displayedNotes = new Set(
        visibleStages.flatMap((stage) => stage.groups.flatMap((group) => group.notes)),
    );
    const noteSections = stages
        .map((stage) => ({
            stage,
            groups: stage.groups
                .filter((group) => !displayedGroupIds.has(group.id))
                .map((group) => ({
                    group,
                    notes: group.notes.filter((note) => !displayedNotes.has(note)),
                }))
                .filter((entry) => entry.notes.length > 0),
        }))
        .filter((entry) => entry.groups.length > 0);

    // One ordered list: table stages and note-only stages interleaved by
    // stage order, so the page reads in the season's own sequence.
    const sections = [
        ...visibleStages.map((stage) => ({ kind: "table" as const, stage })),
        ...noteSections.map((entry) => ({ kind: "notes" as const, ...entry })),
    ].sort((a, b) => a.stage.order - b.stage.order);

    return (
        <section aria-labelledby="standings-title">
            <SectionHeading id="standings-title" title="الترتيب" />

            {visibleStages.length === 0 ? (
                <EmptyState className="mt-4" title="لا يوجد ترتيب لعرضه حالياً" />
            ) : null}

            {sections.length > 0 ? (
                <div className="mt-4 flex flex-col gap-8">
                    {sections.map((section) => {
                        if (section.kind === "notes") {
                            return (
                                <div key={`notes-${section.stage.id}`}>
                                    {/* A stage that also has a table above already
                                        carries its title; do not repeat it. */}
                                    {visibleStages.some(
                                        (stage) => stage.id === section.stage.id,
                                    ) ? null : (
                                        <h3 className="mb-3 text-lg font-bold">
                                            {section.stage.name}
                                        </h3>
                                    )}
                                    <div className="flex flex-col gap-4">
                                        {section.groups.map(({ group, notes }) => (
                                            <div key={group.id}>
                                                <h4 className="mb-1 text-base font-bold text-ink-soft">
                                                    {group.name}
                                                </h4>
                                                {notes.map((note) => (
                                                    <p
                                                        key={note}
                                                        className="text-sm text-ink-muted"
                                                    >
                                                        {note}
                                                    </p>
                                                ))}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        }

                        const stage = section.stage;
                        const panels: TabItem[] = stage.groups.map((group) => ({
                            id: group.id,
                            label: group.name,
                            content: (
                                <StandingsTable
                                    rows={standingsByGroup.get(group.id) ?? []}
                                    caption={`${competitionName} - ${stage.name} - ${group.name}`}
                                    group={group}
                                    scoringRules={stage.scoringRules}
                                />
                            ),
                        }));

                        return (
                            <div key={stage.id}>
                                <h3 className="mb-3 text-lg font-bold">{stage.name}</h3>
                                {panels.length === 1 ? (
                                    <>
                                        <h4 className="mb-2 text-base font-bold text-ink-soft">
                                            {stage.groups[0].name}
                                        </h4>
                                        {panels[0].content}
                                    </>
                                ) : (
                                    <Tabs tabs={panels} label={`مجموعات ${stage.name}`} />
                                )}
                            </div>
                        );
                    })}
                </div>
            ) : null}
        </section>
    );
}
