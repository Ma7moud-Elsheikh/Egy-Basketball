import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { getDataAvailability, getPlayers, getTeamFilterOptions } from "@/lib/data";
import { positionLabels } from "@/lib/labels";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildHref } from "@/lib/url";
import { PLAYER_POSITIONS } from "@/types";
import { PlayerList } from "./player-list";
import { PlayersFilters } from "./players-filters";

const PAGE_SIZE = 24;
// The data layer never returns more than 100 items per request.
const MAX_LIMIT = 96;

// Content of the players page. It reads the URL, so the page wraps it in <Suspense>.
// PRIVACY: getPlayers only returns public players, so hidden ones can never show up here.
export async function PlayersView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    // No player data in the imported dataset: explain, do not show filters
    // over an empty list (and never mix in mock players).
    if (!(await getDataAvailability()).hasPlayers) {
        return (
            <EmptyState
                className="mt-8"
                title="بيانات اللاعبين غير متاحة بعد"
                description="لم يتم استيراد بيانات اللاعبين في هذه النسخة. ستظهر هنا فور توفرها واعتماد نشرها."
            />
        );
    }

    const params = await searchParams;

    const query = firstParam(params.q);
    const team = firstParam(params.team);
    // The position comes from the URL, so it is checked against the allowed values
    const position = PLAYER_POSITIONS.find((item) => item === firstParam(params.position));
    const limit = intParam(firstParam(params.limit), PAGE_SIZE, 1, MAX_LIMIT);

    const [page, teamOptions] = await Promise.all([
        getPlayers({ query, teamId: team, position }, { limit }),
        // Complete list of teams with public players (was first 100 only).
        getTeamFilterOptions("players"),
    ]);

    const hasFilters = Boolean(query || team || position);
    const canLoadMore = page.nextCursor !== null && limit < MAX_LIMIT;

    return (
        <>
            <PlayersFilters
                // A new key resets the fields after every navigation
                key={`${query ?? ""}|${team ?? ""}|${position ?? ""}`}
                query={query}
                team={team}
                position={position}
                teams={teamOptions}
                positions={PLAYER_POSITIONS.map((value) => ({
                    value,
                    label: positionLabels[value],
                }))}
            />

            {page.items.length === 0 ? (
                <EmptyState
                    className="mt-8"
                    title={hasFilters ? "لا توجد نتائج مطابقة" : "لا يوجد لاعبون حالياً"}
                    description={
                        hasFilters
                            ? "جرّب كلمات بحث أخرى أو امسح الفلاتر لعرض كل اللاعبين."
                            : "ستظهر أسماء اللاعبين هنا فور الإعلان عنها."
                    }
                    action={
                        hasFilters ? (
                            <Button href={routes.players} variant="secondary">
                                مسح الفلاتر
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <div className="mt-8">
                    <PlayerList players={page.items} showTeam />
                </div>
            )}

            {canLoadMore ? (
                <div className="mt-10 flex justify-center">
                    <Button
                        href={buildHref(routes.players, {
                            q: query,
                            team,
                            position,
                            limit: Math.min(limit + PAGE_SIZE, MAX_LIMIT),
                        })}
                        variant="secondary"
                        scroll={false}
                    >
                        عرض المزيد
                    </Button>
                </div>
            ) : null}
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function PlayersSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="mt-6 h-28 w-full" />
            <Skeleton className="mt-8 h-64 w-full rounded-card" />
        </div>
    );
}
