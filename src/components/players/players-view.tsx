import { Button } from "@/components/ui/button";
import { PaginationNav } from "@/components/ui/pagination-nav";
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
    // Real pages (?page=), like every other list. A legacy ?limit= link
    // (the old «عرض المزيد») lands on the page that held that many items.
    const legacyLimit = intParam(firstParam(params.limit), 0, 0, 100_000);
    const pageNumber = intParam(
        firstParam(params.page),
        legacyLimit > PAGE_SIZE ? Math.ceil(legacyLimit / PAGE_SIZE) : 1,
        1,
        1000,
    );

    const [page, teamOptions] = await Promise.all([
        getPlayers(
            { query, teamId: team, position },
            { limit: PAGE_SIZE, cursor: String((pageNumber - 1) * PAGE_SIZE) },
        ),
        // Complete list of teams with public players (was first 100 only).
        getTeamFilterOptions("players"),
    ]);

    const hasFilters = Boolean(query || team || position);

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

            <PaginationNav
                page={pageNumber}
                totalPages={Math.ceil(page.total / PAGE_SIZE)}
                hasNext={page.nextCursor !== null}
                hrefForPage={(target) =>
                    buildHref(routes.players, {
                        q: query,
                        team,
                        position,
                        page: target > 1 ? target : undefined,
                    })
                }
                label="صفحات اللاعبين"
            />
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
