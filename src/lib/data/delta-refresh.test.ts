import { describe, expect, it, vi } from "vitest";

// The data layer reads the clock through "@/lib/time", which needs the
// Next.js runtime (same stub as data.test.ts / sitemap.test.ts).
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

import { resolveFollowedTeamIds } from "@/lib/data";
import { getStore } from "./store";
import type { DbRows } from "./db-rows";
import {
    FULL_PULL_MAX_AGE_MS,
    mergeDeltaRows,
    shouldUseDelta,
} from "./db-source";

// Stage 2 limits: after a dashboard save the public dataset refreshes
// by delta (changed rows only) instead of re-pulling ~3.5 MB, and the
// following page resolves slugs in one pass instead of up to 18 paged
// getTeams calls.

function emptyRows(): DbRows {
    return {
        governorates: [],
        ageGroups: [],
        clubs: [],
        teams: [],
        venues: [],
        competitions: [],
        seasons: [],
        stages: [],
        groups: [],
        participations: [],
        matches: [],
        persons: [],
        rosterEntries: [],
        coachAssignments: [],
        newsCategories: [],
        newsArticles: [],
    } as unknown as DbRows;
}

describe("mergeDeltaRows", () => {
    it("upserts changed rows, appends new ones, strips the deletedAt marker", () => {
        const previous = emptyRows();
        previous.matches = [
            { id: "m1", homeScore: 10 },
            { id: "m2", homeScore: 20 },
        ] as unknown as DbRows["matches"];
        const merged = mergeDeltaRows(
            previous,
            {
                matches: [
                    { id: "m1", homeScore: 99, deletedAt: null },
                    { id: "m3", homeScore: 30, deletedAt: null },
                ],
            },
            [],
            [],
        );
        expect(merged.matches).toEqual([
            { id: "m1", homeScore: 99 },
            { id: "m2", homeScore: 20 },
            { id: "m3", homeScore: 30 },
        ]);
        // Previous snapshot is not mutated.
        expect(previous.matches[0]).toEqual({ id: "m1", homeScore: 10 });
    });

    it("removes soft-deleted rows and un-published roster entries", () => {
        const previous = emptyRows();
        previous.teams = [{ id: "t1" }, { id: "t2" }] as unknown as DbRows["teams"];
        previous.rosterEntries = [
            { id: "r1", isPublic: true },
            { id: "r2", isPublic: true },
        ] as unknown as DbRows["rosterEntries"];
        const merged = mergeDeltaRows(
            previous,
            {
                teams: [{ id: "t1", deletedAt: "2026-12-31T00:00:00Z" }],
                rosterEntries: [{ id: "r2", isPublic: false, deletedAt: null }],
            },
            [],
            [],
        );
        expect(merged.teams.map((row) => row.id)).toEqual(["t2"]);
        expect(merged.rosterEntries.map((row) => row.id)).toEqual(["r1"]);
    });

    it("resurrects a previously deleted row when it comes back live", () => {
        const previous = emptyRows();
        const merged = mergeDeltaRows(
            previous,
            { clubs: [{ id: "c1", name: "نادٍ", deletedAt: null }] },
            [],
            [],
        );
        expect(merged.clubs).toEqual([{ id: "c1", name: "نادٍ" }]);
    });

    it("leaves untouched tables and replaces ageGroups/persons whole", () => {
        const previous = emptyRows();
        previous.clubs = [{ id: "c1" }] as unknown as DbRows["clubs"];
        const merged = mergeDeltaRows(
            previous,
            {},
            [{ code: "u18", label: "تحت 18" }],
            [{ id: "p1", displayName: "لاعب" }],
        );
        expect(merged.clubs).toEqual([{ id: "c1" }]);
        expect(merged.ageGroups).toEqual([{ code: "u18", label: "تحت 18" }]);
        expect(merged.persons).toEqual([{ id: "p1", displayName: "لاعب" }]);
    });
});

describe("shouldUseDelta", () => {
    it("needs a snapshot younger than the full-pull max age", () => {
        const now = 10 * FULL_PULL_MAX_AGE_MS;
        expect(shouldUseDelta(null, now)).toBe(false);
        expect(shouldUseDelta({ fullPullAtMs: now - 1000 }, now)).toBe(true);
        expect(shouldUseDelta({ fullPullAtMs: now - FULL_PULL_MAX_AGE_MS }, now)).toBe(false);
        expect(shouldUseDelta({ fullPullAtMs: now - FULL_PULL_MAX_AGE_MS - 1 }, now)).toBe(false);
    });
});

describe("resolveFollowedTeamIds (following page, one pass)", () => {
    it("resolves team slugs and every team of followed clubs, ignoring unknowns", async () => {
        const store = await getStore();
        const team = store.teams.find((item) => item.clubId !== null);
        const club = store.clubs.find((item) => item.id === team?.clubId);
        expect(team && club).toBeTruthy();

        const byTeam = await resolveFollowedTeamIds([team!.slug, "no-such-team"], []);
        expect(byTeam).toEqual([team!.id]);

        const byClub = await resolveFollowedTeamIds([], [club!.slug, "no-such-club"]);
        const expected = store.teams
            .filter((item) => item.clubId === club!.id)
            .map((item) => item.id);
        expect(new Set(byClub)).toEqual(new Set(expected));
        expect(byClub.length).toBe(expected.length); // no duplicates

        expect(await resolveFollowedTeamIds([], [])).toEqual([]);
    });
});
