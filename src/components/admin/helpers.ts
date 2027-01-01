import { cairoWallTimeToISO } from "@/lib/cairo-time";
import { normalizeSearchText } from "@/lib/text";
import type { AdminDataset } from "@/lib/admin/types";
import type {
    Club,
    Competition,
    Group,
    Match,
    Season,
    Stage,
    Team,
} from "@/types";

// Shared lookups and small conversions for the admin screens.
// Everything here works on the merged AdminDataset the provider exposes;
// nothing invents data — unknown relations render as an honest fallback.

export type AdminIndexes = {
    competitions: Map<string, Competition>;
    seasons: Map<string, Season>;
    stages: Map<string, Stage>;
    groups: Map<string, Group>;
    clubs: Map<string, Club>;
    teams: Map<string, Team>;
    /** seasonId -> competition */
    competitionOfSeason: Map<string, Competition>;
    /** stageId -> season */
    seasonOfStage: Map<string, Season>;
    /** groupId -> stage */
    stageOfGroup: Map<string, Stage>;
    /** groupId -> competition (through stage + season) */
    competitionOfGroup: Map<string, Competition>;
    /** groupId -> participating team ids */
    teamIdsOfGroup: Map<string, string[]>;
};

function byId<T extends { id: string }>(items: readonly T[]): Map<string, T> {
    return new Map(items.map((item) => [item.id, item]));
}

export function buildIndexes(dataset: AdminDataset): AdminIndexes {
    const competitions = byId(dataset.competitions);
    const seasons = byId(dataset.seasons);
    const stages = byId(dataset.stages);
    const groups = byId(dataset.groups);

    const competitionOfSeason = new Map<string, Competition>();
    for (const season of dataset.seasons) {
        const competition = competitions.get(season.competitionId);
        if (competition) competitionOfSeason.set(season.id, competition);
    }

    const seasonOfStage = new Map<string, Season>();
    for (const stage of dataset.stages) {
        const season = seasons.get(stage.seasonId);
        if (season) seasonOfStage.set(stage.id, season);
    }

    const stageOfGroup = new Map<string, Stage>();
    const competitionOfGroup = new Map<string, Competition>();
    for (const group of dataset.groups) {
        const stage = stages.get(group.stageId);
        if (!stage) continue;
        stageOfGroup.set(group.id, stage);
        const season = seasons.get(stage.seasonId);
        const competition = season
            ? competitions.get(season.competitionId)
            : undefined;
        if (competition) competitionOfGroup.set(group.id, competition);
    }

    const teamIdsOfGroup = new Map<string, string[]>();
    for (const participation of dataset.participations) {
        const list = teamIdsOfGroup.get(participation.groupId) ?? [];
        list.push(participation.teamId);
        teamIdsOfGroup.set(participation.groupId, list);
    }

    return {
        competitions,
        seasons,
        stages,
        groups,
        clubs: byId(dataset.clubs),
        teams: byId(dataset.teams),
        competitionOfSeason,
        seasonOfStage,
        stageOfGroup,
        competitionOfGroup,
        teamIdsOfGroup,
    };
}

/** Seasons of one competition, current first then by label. */
export function seasonsOfCompetition(
    dataset: AdminDataset,
    competitionId: string,
): Season[] {
    return dataset.seasons
        .filter((season) => season.competitionId === competitionId)
        .sort((a, b) =>
            a.isCurrent === b.isCurrent
                ? a.label.localeCompare(b.label, "ar")
                : a.isCurrent
                  ? -1
                  : 1,
        );
}

export function stagesOfSeason(dataset: AdminDataset, seasonId: string): Stage[] {
    return dataset.stages
        .filter((stage) => stage.seasonId === seasonId)
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "ar"));
}

export function groupsOfStage(dataset: AdminDataset, stageId: string): Group[] {
    return dataset.groups
        .filter((group) => group.stageId === stageId)
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "ar"));
}

/** Teams participating in a group, in participation order. */
export function teamsOfGroup(
    dataset: AdminDataset,
    indexes: AdminIndexes,
    groupId: string,
): Team[] {
    const ids = indexes.teamIdsOfGroup.get(groupId) ?? [];
    return ids
        .map((id) => indexes.teams.get(id))
        .filter((team): team is Team => team !== undefined);
}

export function teamName(indexes: AdminIndexes, teamId: string): string {
    return indexes.teams.get(teamId)?.name ?? "فريق غير معروف";
}

export function competitionName(indexes: AdminIndexes, competitionId: string): string {
    return indexes.competitions.get(competitionId)?.name ?? "بطولة غير معروفة";
}

/** "البطولة — الموسم — المرحلة — المجموعة" context label for a group. */
export function groupContextLabel(indexes: AdminIndexes, groupId: string): string {
    const group = indexes.groups.get(groupId);
    if (!group) return "مجموعة غير معروفة";
    const stage = indexes.stageOfGroup.get(groupId);
    const season = stage ? indexes.seasonOfStage.get(stage.id) : undefined;
    const competition = indexes.competitionOfGroup.get(groupId);
    return [competition?.name, season?.label, stage?.name, group.name]
        .filter((part): part is string => Boolean(part))
        .join(" — ");
}

export function matchLabel(indexes: AdminIndexes, match: Match): string {
    return `${teamName(indexes, match.homeTeamId)} × ${teamName(indexes, match.awayTeamId)}`;
}

/** New local id for entities created in the dashboard. */
export function newAdminId(prefix: string): string {
    const uuid =
        typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    return `admin-${prefix}-${uuid}`;
}

/**
 * URL slug from a name: Latin letters/digits only, kebab-case. An
 * Arabic-only name slugifies to "" — deliberately NO silent timestamp
 * fallback (Phase 2): the form must ask for an English slug instead of
 * publishing an unreadable `club-m3x9…` link. Callers derive from the
 * English name first (see deriveSlug) and let schema validation reject
 * an empty slug with a clear message.
 */
export function slugify(name: string): string {
    return name
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 120)
        .replace(/-+$/g, "");
}

/**
 * Slug for a new/edited entity: the English name wins when present
 * (readable links), otherwise the (possibly Latin) display name.
 * Returns "" when neither yields Latin text — the admin then types the
 * slug by hand; nothing is invented.
 */
export function deriveSlug(name: string, nameEn?: string | null): string {
    return slugify(nameEn ?? "") || slugify(name);
}

/**
 * Readable id for a NEW match: `match-YYYYMMDD-<home-slug>-vs-<away-slug>-<6 random>`.
 * The date is the match day in Cairo time. Team slugs are re-slugified
 * (imported ones may carry double hyphens) and capped so ids stay
 * sane; the random tail keeps same-day rematches distinct. Existing
 * matches keep their id forever — this runs only at creation.
 */
export function newMatchId(input: {
    startsAt: string;
    homeSlug: string;
    awaySlug: string;
    /** Injectable for tests; defaults to crypto-backed randomness. */
    random?: () => string;
}): string {
    const date = new Date(input.startsAt);
    let day = "00000000";
    if (!Number.isNaN(date.getTime())) {
        const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Africa/Cairo",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        }).formatToParts(date);
        const get = (type: string) =>
            parts.find((part) => part.type === type)?.value ?? "00";
        day = `${get("year")}${get("month")}${get("day")}`;
    }
    const part = (slug: string, fallback: string) =>
        slugify(slug).slice(0, 40).replace(/-+$/g, "") || fallback;
    const tail = (input.random ?? randomTail)()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 6)
        .padEnd(6, "0");
    return `match-${day}-${part(input.homeSlug, "home")}-vs-${part(input.awaySlug, "away")}-${tail}`;
}

function randomTail(): string {
    const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
    if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
        const bytes = new Uint8Array(6);
        crypto.getRandomValues(bytes);
        return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
    }
    return Array.from({ length: 6 }, () =>
        alphabet[Math.floor(Math.random() * alphabet.length)],
    ).join("");
}

/** Empty text input -> null, otherwise the trimmed value. */
export function textOrNull(value: string | null | undefined): string | null {
    const trimmed = (value ?? "").trim();
    return trimmed ? trimmed : null;
}

/** ISO instant -> value for <input type="datetime-local"> in Cairo time. */
export function toDateTimeLocal(iso: string | null | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(date);
    const get = (type: string) =>
        parts.find((part) => part.type === type)?.value ?? "00";
    return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/**
 * Value of <input type="datetime-local"> (wall time in Cairo) -> ISO instant.
 * Egypt is UTC+2 year-round since 2023's DST return it is +3 in summer;
 * resolving through Intl keeps this correct in both seasons.
 */
export function fromDateTimeLocal(value: string): string {
    if (!value) return "";
    // Append Cairo's true offset for that day. Never round-trip through
    // toLocaleString + new Date(string): that re-parses in the browser's
    // own zone and cancels out when the browser is in Africa/Cairo,
    // storing the wall time as UTC (+2h/+3h display shift).
    const iso = cairoWallTimeToISO(value);
    if (!iso || Number.isNaN(new Date(iso).getTime())) return "";
    return new Date(iso).toISOString();
}

/** Current Cairo wall time as a datetime-local value, for new entities. */
export function nowDateTimeLocal(): string {
    return toDateTimeLocal(new Date().toISOString());
}

/** Arabic-insensitive search normalization for admin lists. */
export function normalizeSearch(value: string): string {
    return normalizeSearchText(value);
}

export function matchesSearch(haystack: string, query: string): boolean {
    const normalizedQuery = normalizeSearch(query);
    if (!normalizedQuery) return true;
    return normalizeSearch(haystack).includes(normalizedQuery);
}

// ---------------------------------------------------------------------------
// SearchableSelect pending-text logic (Phase 2). Typing in the picker is
// NOT a selection: while the typed text differs from the current
// selection's label the field is "pending" and its form must refuse to
// submit — otherwise a typed-but-unpicked club name saved silently as
// «بدون نادٍ». These helpers are pure so the rules are unit-tested.
// ---------------------------------------------------------------------------

export type PickerOption = { value: string; label: string };

/**
 * Is there typed text that does not correspond to the current
 * selection? `query` is null when the admin has not typed since the
 * last pick (the input then shows the selection label). Clearing the
 * text while a value is selected is pending too (the visible field no
 * longer matches what would be saved); clearing with nothing selected
 * is not.
 */
export function isPendingSelection(
    query: string | null,
    selectedLabel: string | undefined,
): boolean {
    if (query === null) return false;
    return normalizeSearch(query) !== normalizeSearch(selectedLabel ?? "");
}

/**
 * The single option whose label equals the typed text after Arabic
 * normalization («الزمالك» typed with different hamza/ta-marbuta still
 * matches), or null when zero or several options match — ambiguity is
 * never auto-picked. The explicit empty choice participates when
 * `emptyLabel` is given, so typing it exactly selects «بدون …».
 */
export function exactOptionMatch(
    options: readonly PickerOption[],
    query: string,
    emptyLabel?: string,
): PickerOption | null {
    const target = normalizeSearch(query);
    if (!target) return null;
    const pool: PickerOption[] =
        emptyLabel !== undefined
            ? [{ value: "", label: emptyLabel }, ...options]
            : [...options];
    const matches = pool.filter(
        (option) => normalizeSearch(option.label) === target,
    );
    return matches.length === 1 ? matches[0] : null;
}
