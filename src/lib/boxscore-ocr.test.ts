import { describe, expect, it } from "vitest";
import { parseBoxScoreText, parsePlayerLine } from "./boxscore-ocr";

describe("box score OCR parser", () => {
    it("parses a player row with minutes, shooting, efficiency and points", () => {
        const p = parsePlayerLine("| *16 |Fayouz Mohamed | 37:46 | 4/16 | 25.0] 4/14 [286] 022 [ 00 | 16/22] 727 |10f11] 21 |1[4Jo|3[3]8]of27] 24");
        expect(p?.jersey).toBe("16");
        expect(p?.minutes).toBe("37:46");
        expect(p?.shooting).toBe("4/16");
        expect(p?.points).toBe(24);
    });
    it("builds teams from a sheet and ignores totals", () => {
        const page = parseBoxScoreText([
            "Alex Zone (U16 Girls)-Finals FIBA Box Score",
            "Smouha Sporting Club (SSC) Assistant Coach(es):",
            "| 3 | Karma Ghoubashy | 26:48 | 1/8 [125] 1/4 [250] 04 [00] 26 [333 [6 [1] 7 [3]1]2]ofa]6[8]4] 4 |",
            "Totals ~~ |20000]18/86[209[ 16/62 [258 2/24] 8.3 [32/55 | 582 [3532] 67 [14]22[12] 5 [32[20]-2]55] 70 |",
            "Olympic Sporting Club (OSC) Assistant Coach(es):",
            "| 1 | Lily Hossam | 16:16 | 0/8 |00f 02 | 00 |o4 foo] 24 [500 [0JoJo Jo[3]1fo[1]2[{8]8] 2 |",
        ].join("\n"));
        expect(page?.teams.map((t) => t.name)).toEqual(["Smouha Sporting Club", "Olympic Sporting Club"]);
        expect(page?.teams[0].players[0].points).toBe(4);
        expect(page?.teams[1].players[0].name).toContain("Lily");
    });
    it("parses real OCR text from the 2026-12-25 sheet photo", () => {
        // Verbatim lines from tesseract (eng, psm 6) on Mahmoud's photo.
        const page = parseBoxScoreText([
            "ae Alex Zone (U16 Girls)-Finals FIBA Box Score",
            "Smouha Sporting Club (SSC) Assistant Coaches):",
            "|_3_ [karma Ghoubashy [ 2648 | ve [125] 14 [250[o4]oo|] 26 [333 [elit 7 [3ti[2fo[sfe[sla[ ¢ |",
            "| *14 [MariamMbhamed | 25:56 [ 18 [125] 16 [re7[o2]ool 22 [rooofofel s [if2tolif2i2fats| 4 |",
            "[ *15 [lailaMbhamed 19:28 | ano [4oo[ 3@ [375] 12 [soo] 1 | 333 [2[2[ 4 [s[3f2qi[s[3[sfe] 10 |",
            "Olympic Sporting Club (OSC) Assistant Coach(es):",
            "|_ 4 [LilyHossam [ i616 | o6 [oo] o2 [oo [oafoo] a4 [ soofofo] o fof3{ifo]if2{-sf-sl 2 |",
            "| *17[AmanaAnmed | 3744 | 510 [500] 36 | 600 | 25 [4oo[ 9n2 | 750 [3 [7 [io [ 7] 3f2to[i [ale [2a] 21 |",
            "| 44 [RodainaMostafa_ | 23:31 [ at [18.2] 04 | oo [a7 [zee] a6 | oo7 [2ts{ 7 folati[i{3ls{atal 10 |",
        ].join("\n"));
        expect(page?.teams.map((t) => t.name)).toEqual(["Smouha Sporting Club", "Olympic Sporting Club"]);
        const players = page!.teams.flatMap((t) => t.players);
        expect(players.length).toBeGreaterThanOrEqual(5);
        expect(players.every((p) => p.points >= 0 && p.points <= 80)).toBe(true);
        expect(page!.teams[0].players.some((p) => p.points === 10)).toBe(true);
    });
});
