import type { StatPlayer, StatTeam, StatsPage } from "./stats-pages";

// Best-effort parser for FIBA box-score OCR text. OCR merges digits and
// mangles names, so the dashboard always shows an editable preview and
// nothing is saved until the admin confirms after review.

const uid = () => Math.random().toString(36).slice(2, 9);

function nums(text: string): number[] {
    return (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/** Parse one player line; returns null when it does not look like a row. */
export function parsePlayerLine(line: string): StatPlayer | null {
    const clean = line.replace(/[|[\]{}_“”‘’"`]/g, " ").replace(/\s+/g, " ").trim();
    const m = clean.match(/^\*?\s*(\d{1,2})\s+(.+)$/);
    if (!m) return null;
    const [, jersey, afterJersey] = m;
    const stop = afterJersey.search(/\b\d{1,2}[:;]\d{2}\b|\b\d{4}\b|\b(DNP|ON|OWE)\b/);
    if (stop < 2) return null;
    const name = afterJersey.slice(0, stop).replace(/\(C\)/g, "").replace(/[^A-Za-z'’.\- ]/g, " ").replace(/\s+/g, " ").trim();
    const rest = afterJersey.slice(stop);
    if (name.length < 3 || !/[A-Za-z]{3}/.test(name)) return null;
    if (/totals|team|coach/i.test(name)) return null;
    const dnp = /\b(DNP|ON|OWE)\b/i.test(rest) && !/\d{1,2}:\d{2}/.test(rest);
    const minMatch = rest.match(/(\d{1,2})[:;](\d{2})/) ?? rest.match(/\b(\d{2})(\d{2})\b/);
    const minutes = dnp ? "0:00" : minMatch ? `${minMatch[1]}:${minMatch[2]}` : "0:00";
    const afterMin = minMatch ? rest.slice(rest.indexOf(minMatch[0]) + minMatch[0].length) : rest;
    const shootingMatch = afterMin.replace(/[oO](?=\s*\/)/g, "0").match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
    const shooting = shootingMatch ? `${shootingMatch[1]}/${shootingMatch[2]}` : "0/0";
    const tail = nums(afterMin.replace(/\d+\s*\/\s*\d+/g, " "));
    // FIBA order after FG%: 2P m/a %, 3P m/a %, FT m/a %, OR DR TOT AS TO ST BS PF FD +/- EF PTS
    // OCR often merges neighbours, so take reliable anchors: last = PTS,
    // second-last = EF when present.
    // OCR merges neighbouring cells; a merged tail value is implausibly
    // large for one player's points/efficiency, so fall back to its last
    // two digits rather than publishing a nonsense number for review.
    const sane = (v: number) => (Math.abs(v) > 80 ? Number(String(Math.trunc(Math.abs(v))).slice(-2)) : Math.round(v));
    const points = tail.length ? Math.max(0, sane(tail[tail.length - 1])) : 0;
    const efficiency = tail.length > 1 ? sane(tail[tail.length - 2]) : 0;
    return {
        id: uid(), name, jersey, played: dnp ? 0 : 1, minutes,
        points, rebounds: 0, assists: 0, steals: 0, blocks: 0,
        shooting, efficiency,
    };
}

export function parseBoxScoreText(text: string): StatsPage | null {
    const lines = text.split(/\r?\n/);
    const titleLine = lines.find((l) => /finals|box score|zone/i.test(l))?.trim() ?? "";
    const matchLine = lines.find((l) => /\d{2,3}\s*[—–-]\s*\d{2,3}/.test(l) && /club/i.test(l))?.trim() ?? "";
    const teams: StatTeam[] = [];
    let current: StatTeam | null = null;
    for (const line of lines) {
        const teamMatch = line.match(/([A-Za-z][A-Za-z ]*?(?:Sporting Club|Club|SC|OSC|SSC))\s*(?:\(([A-Z]{2,4})\))?\s*(?:Assistant|$)/i);
        const player = parsePlayerLine(line);
        if (!player && teamMatch && !/totals/i.test(line) && line.length < 90) {
            const name = teamMatch[1].replace(/\s+/g, " ").trim();
            if (name.length > 3 && !teams.some((t) => t.name === name)) {
                current = { id: uid(), name, players: [] };
                teams.push(current);
            }
            continue;
        }
        if (player) {
            if (!current) { current = { id: uid(), name: "فريق 1", players: [] }; teams.push(current); }
            if (!current.players.some((p) => p.jersey === player.jersey && p.name === player.name))
                current.players.push(player);
        }
    }
    const withPlayers = teams.filter((t) => t.players.length);
    if (!withPlayers.length) return null;
    return {
        id: uid(), slug: `boxscore-${uid()}`,
        title: titleLine ? `إحصائيات مباراة — ${titleLine.replace(/FIBA Box Score/i, "").trim()}` : "إحصائيات مباراة من ورقة رسمية",
        competition: matchLine, season: "", source: "ورقة إحصائيات رسمية مرفوعة — راجع الأرقام قبل النشر",
        updatedAt: "", teams: withPlayers,
    };
}
