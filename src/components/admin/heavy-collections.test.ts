import { describe, expect, it } from "vitest";

import { pollPercentages } from "@/lib/poll";
import {
    heavyStateAfterFullSeed,
    heavyStateAfterLiteSeed,
    initialHeavyState,
    missingHeavyCollections,
    toolsViewState,
    upcomingScheduledMatches,
    withHeavyState,
} from "./heavy-collections";

// Phase 3 poll tools: a lite re-seed must reset the heavy load state
// (the old "already loaded" set survived it, so matches were never
// re-fetched and the tools claimed «مفيش مباريات قادمة»), and the
// empty message is only for a completed load with nothing scheduled.
describe("heavy collections load state", () => {
    it("lite seed resets every heavy collection to missing", () => {
        const loaded = heavyStateAfterFullSeed();
        expect(missingHeavyCollections(loaded, ["matches", "participations"])).toEqual([]);
        const afterLite = heavyStateAfterLiteSeed();
        expect(missingHeavyCollections(afterLite, ["matches", "participations"])).toEqual([
            "matches",
            "participations",
        ]);
        expect(initialHeavyState()).toEqual(afterLite);
    });

    it("loading and ready are not re-fetched; error retries", () => {
        let state = heavyStateAfterLiteSeed();
        state = withHeavyState(state, ["matches"], "loading");
        expect(missingHeavyCollections(state, ["matches", "participations"])).toEqual([
            "participations",
        ]);
        state = withHeavyState(state, ["matches"], "error");
        expect(missingHeavyCollections(state, ["matches"])).toEqual(["matches"]);
        state = withHeavyState(state, ["matches", "participations"], "ready");
        expect(missingHeavyCollections(state, ["matches", "participations"])).toEqual([]);
    });

    it("tools view: loading/error before empty, empty only when loaded", () => {
        const base = { mode: "database" as const, upcomingCount: 0 };
        expect(toolsViewState({ ...base, heavyState: heavyStateAfterLiteSeed() })).toBe(
            "loading",
        );
        expect(
            toolsViewState({
                ...base,
                heavyState: withHeavyState(heavyStateAfterLiteSeed(), ["matches"], "loading"),
            }),
        ).toBe("loading");
        expect(
            toolsViewState({
                ...base,
                heavyState: withHeavyState(heavyStateAfterLiteSeed(), ["matches"], "error"),
            }),
        ).toBe("error");
        expect(toolsViewState({ ...base, heavyState: heavyStateAfterFullSeed() })).toBe(
            "empty",
        );
        expect(
            toolsViewState({
                mode: "database",
                heavyState: heavyStateAfterFullSeed(),
                upcomingCount: 2,
            }),
        ).toBe("ready");
        // Local mode carries the full dataset: no loading gate.
        expect(
            toolsViewState({
                mode: "local",
                heavyState: heavyStateAfterLiteSeed(),
                upcomingCount: 0,
            }),
        ).toBe("empty");
    });

    it("a newly added scheduled match appears in the tools list, soonest first", () => {
        const matches = [
            { id: "old-finished", status: "finished", startsAt: "2027-01-02T18:00:00Z" },
            { id: "later", status: "scheduled", startsAt: "2027-01-10T18:00:00Z" },
            { id: "just-added", status: "scheduled", startsAt: "2027-01-05T18:00:00Z" },
            { id: "postponed", status: "postponed", startsAt: "2027-01-03T18:00:00Z" },
        ];
        expect(upcomingScheduledMatches(matches).map((match) => match.id)).toEqual([
            "just-added",
            "later",
        ]);
    });

    it("poll percentages come from the real counts and sum to 100", () => {
        expect(pollPercentages({ home: 3, away: 1 })).toEqual({
            home: 75,
            away: 25,
            total: 4,
        });
        expect(pollPercentages({ home: 1, away: 2 })).toEqual({
            home: 33,
            away: 67,
            total: 3,
        });
        expect(pollPercentages({ home: 0, away: 0 })).toBeNull();
        expect(pollPercentages(null)).toBeNull();
    });
});
