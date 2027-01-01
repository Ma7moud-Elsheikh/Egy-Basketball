import { describe, expect, it, vi } from "vitest";

// Poll vote atomicity (Stage 4): castVote must perform poll creation +
// vote insert + counter increment as ONE SQL statement, so a crash or
// a concurrent first-vote can never drift the counter from the votes.
// The database is faked at the @/db boundary; the match lookup uses
// the query builder, the vote itself must be a single execute().

const execute = vi.fn();
const selectWhere = vi.fn();

vi.mock("next/cache", () => ({
    cacheLife: vi.fn(),
    cacheTag: vi.fn(),
}));

vi.mock("@/db/index", () => ({
    hasDatabaseUrl: () => true,
    getDb: () => ({
        select: () => ({
            from: () => ({
                where: () => ({
                    limit: async () => [
                        {
                            id: "match-1",
                            status: "scheduled",
                            startsAt: new Date(Date.now() + 3_600_000),
                        },
                    ],
                }),
            }),
        }),
        execute,
    }),
}));

describe("castVote atomicity", () => {
    it("issues exactly one statement containing vote insert + counter update", async () => {
        execute.mockResolvedValue({ rows: [{ inserted: 1, home: 3, away: 2 }] });
        const { castVote } = await import("./content");
        const result = await castVote("match-1", "home", "voter-hash");
        expect(result).toEqual({
            ok: true,
            counts: { home: 3, away: 2, total: 5 },
            alreadyVoted: false,
        });
        expect(execute).toHaveBeenCalledTimes(1);
        const statement = JSON.stringify(execute.mock.calls[0][0]);
        expect(statement).toContain("INSERT INTO poll_votes");
        expect(statement).toContain("ON CONFLICT (poll_id, voter_hash) DO NOTHING");
        expect(statement).toContain("UPDATE fan_polls");
        expect(statement).toContain("INSERT INTO fan_polls");
    });

    it("repeat vote reports alreadyVoted and does not double count", async () => {
        execute.mockClear();
        execute.mockResolvedValue({ rows: [{ inserted: 0, home: 3, away: 2 }] });
        const { castVote } = await import("./content");
        const result = await castVote("match-1", "away", "voter-hash");
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.alreadyVoted).toBe(true);
            expect(result.counts.total).toBe(5);
        }
        expect(execute).toHaveBeenCalledTimes(1);
        void selectWhere;
    });
});
