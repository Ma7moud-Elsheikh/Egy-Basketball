import { authorizeAdminRequestFull } from "@/lib/admin/session-store";
import { logSafeError } from "@/lib/server/safe-log";
import { getAdminDbPort, listAdminPage } from "@/lib/admin/db-repository";
import { applyAdminListQuery, parseAdminListQuery } from "@/lib/admin/list-query";
import { getAdminSeed } from "@/lib/data";

// GET /api/admin/list?collection=matches|teams|clubs|venues|news|participations
//     &q=&page=&pageSize=&sort=&dir=&<filter>=
//
// Server-side search/sort/pagination for the heavy dashboard lists
// (Stage 4). In database mode the query runs in Postgres and one page
// costs kilobytes; in local-overlay mode the same contract is applied
// over the local snapshot (the overlay itself stays client-side, so
// local edits are merged by the provider after fetching).
// Registrations keep their own endpoint (/api/admin/registrations).

export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
    const verdict = await authorizeAdminRequestFull(request.headers.get("cookie"));
    if (!verdict.ok) {
        return Response.json(
            { error: verdict.error },
            { status: verdict.status, headers: NO_STORE },
        );
    }
    const parsed = parseAdminListQuery(new URL(request.url).searchParams);
    if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
    }
    const query = parsed.query;
    try {
        const port = getAdminDbPort();
        if (!port) {
            const dataset = await getAdminSeed();
            const items = dataset[query.collection] as unknown as Record<string, unknown>[];
            // Local search haystacks mirror the old client filters.
            const byId = new Map(dataset.teams.map((team) => [team.id, team.name]));
            const clubById = new Map(dataset.clubs.map((club) => [club.id, club.name]));
            const groupById = new Map(dataset.groups.map((group) => [group.id, group]));
            const stageById = new Map(dataset.stages.map((stage) => [stage.id, stage]));
            const seasonById = new Map(dataset.seasons.map((season) => [season.id, season]));
            const competitionById = new Map(
                dataset.competitions.map((competition) => [competition.id, competition]),
            );
            const competitionOfGroup = (groupId: string) => {
                const group = groupById.get(groupId);
                const stage = group ? stageById.get(group.stageId) : undefined;
                const season = stage ? seasonById.get(stage.seasonId) : undefined;
                return season ? competitionById.get(season.competitionId) : undefined;
            };
            const searchText = (item: Record<string, unknown>): string => {
                if (query.collection === "matches") {
                    return [
                        byId.get(String(item.homeTeamId)) ?? "",
                        byId.get(String(item.awayTeamId)) ?? "",
                        competitionOfGroup(String(item.groupId))?.name ?? "",
                        groupById.get(String(item.groupId))?.name ?? "",
                        String(item.venueName ?? ""),
                    ].join(" ");
                }
                if (query.collection === "teams") {
                    return `${item.name ?? ""} ${item.nameEn ?? ""} ${item.squadLabel ?? ""} ${
                        item.clubId ? (clubById.get(String(item.clubId)) ?? "") : ""
                    }`;
                }
                if (query.collection === "news") return `${item.title ?? ""} ${item.excerpt ?? ""}`;
                if (query.collection === "clubs") {
                    return `${item.name ?? ""} ${item.nameEn ?? ""} ${item.city ?? ""} ${item.slug ?? ""}`;
                }
                if (query.collection === "venues") {
                    return `${item.name ?? ""} ${item.area ?? ""} ${item.address ?? ""} ${item.slug ?? ""}`;
                }
                return `${item.id ?? ""} ${item.groupId ?? ""} ${item.teamId ?? ""}`;
            };
            const { items: pageItems, total } = applyAdminListQuery(items, query, searchText, (item, field, value) =>
                field === "competitionId"
                    ? competitionOfGroup(String(item.groupId))?.id === value
                    : true,
            );
            return Response.json(
                { items: pageItems, total, page: query.page, pageSize: query.pageSize },
                { headers: NO_STORE },
            );
        }
        const result = await listAdminPage(port, query);
        return Response.json(result, { headers: NO_STORE });
    } catch (error) {
        logSafeError("admin list query failed", error);
        return Response.json(
            { error: "تعذّر جلب القائمة من قاعدة البيانات. حاول مرة أخرى." },
            { status: 502, headers: NO_STORE },
        );
    }
}
