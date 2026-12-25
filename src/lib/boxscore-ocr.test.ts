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
});
