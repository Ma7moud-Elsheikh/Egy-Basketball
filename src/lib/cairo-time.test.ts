import { describe, expect, it } from "vitest";
import { cairoWallTimeToISO, getCairoDateKey, relativeToCairoISO } from "./cairo-time";

// These tests rely on the time zone data of the Node.js version in use.
// Egypt's daylight saving time (since 2023): from the last Friday of April
// to the last Thursday of October. In 2026 it ends at the end of Thursday, October 29.

describe("relativeToCairoISO", () => {
    const winterNow = new Date("2026-11-02T10:00:00Z");

    it("uses the winter offset (+02:00) outside daylight saving time", () => {
        expect(relativeToCairoISO(winterNow, 0, "18:30")).toBe("2026-11-02T18:30:00+02:00");
    });

    it("uses the summer offset (+03:00) during daylight saving time", () => {
        const summerNow = new Date("2026-07-15T10:00:00Z");
        expect(relativeToCairoISO(summerNow, 0, "18:30")).toBe("2026-07-15T18:30:00+03:00");
    });

    it("picks the offset of the target day, not of today", () => {
        // From November 2 (winter time), a week back is October 26 (still summer time)
        expect(relativeToCairoISO(winterNow, -7, "09:00")).toBe("2026-10-26T09:00:00+03:00");
        expect(relativeToCairoISO(winterNow, -3, "09:00")).toBe("2026-10-30T09:00:00+02:00");
    });

    it("moves forwards and backwards by whole days", () => {
        expect(relativeToCairoISO(winterNow, 1, "09:00")).toBe("2026-11-03T09:00:00+02:00");
        expect(relativeToCairoISO(winterNow, 29, "10:00")).toBe("2026-12-01T10:00:00+02:00");
    });

    it("uses the Cairo calendar day, not the UTC day", () => {
        // 22:30 UTC on November 2 is already 00:30 on November 3 in Cairo
        const lateEvening = new Date("2026-11-02T22:30:00Z");
        expect(relativeToCairoISO(lateEvening, 0, "10:00")).toBe("2026-11-03T10:00:00+02:00");
    });
});

describe("getCairoDateKey", () => {
    it("returns the Cairo day of an instant", () => {
        expect(getCairoDateKey(new Date("2026-11-02T21:59:00Z"))).toBe("2026-11-02");
        expect(getCairoDateKey(new Date("2026-11-02T22:30:00Z"))).toBe("2026-11-03");
    });

    it("accepts an ISO string with an offset", () => {
        expect(getCairoDateKey("2026-11-02T23:30:00+02:00")).toBe("2026-11-02");
    });
});

describe("cairoWallTimeToISO", () => {
    it("winter wall time gets +02:00 regardless of runtime zone", () => {
        expect(cairoWallTimeToISO("2026-12-30T18:00")).toBe("2026-12-30T18:00:00+02:00");
        expect(new Date(cairoWallTimeToISO("2026-12-30T18:00")).toISOString()).toBe(
            "2026-12-30T16:00:00.000Z",
        );
    });
    it("summer wall time gets +03:00", () => {
        expect(cairoWallTimeToISO("2026-07-15T18:00")).toBe("2026-07-15T18:00:00+03:00");
    });
    it("rejects malformed values", () => {
        expect(cairoWallTimeToISO("")).toBe("");
        expect(cairoWallTimeToISO("30/12/2026 18:00")).toBe("");
    });
});
