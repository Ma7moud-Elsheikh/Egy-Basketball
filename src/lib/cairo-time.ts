import { siteConfig } from "@/config/site";
import type { ISODateTime } from "@/types";

// Pure date helpers for the Cairo time zone.
// They do not depend on Next.js, so they can be tested directly.
// The function that reads the clock lives in time.ts.

const TIME_ZONE = siteConfig.timeZone;

type DateParts = { year: number; month: number; day: number };

const pad2 = (value: number): string => String(value).padStart(2, "0");

/** Reads the calendar date of an instant as seen in Cairo. */
// One shared formatter: creating Intl.DateTimeFormat per call made listing
// thousands of matches by day needlessly slow.
const datePartsFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

function getCairoDateParts(date: Date): DateParts {
    const parts = datePartsFormatter.formatToParts(date);

    const read = (type: "year" | "month" | "day"): number =>
        Number(parts.find((part) => part.type === type)?.value);

    return { year: read("year"), month: read("month"), day: read("day") };
}

/**
 * Returns the Cairo UTC offset (for example "+03:00") for a calendar day.
 * Egypt uses daylight saving time, so the offset changes during the year.
 * Noon UTC is used as the probe because it always falls inside the same Cairo day,
 * and DST changes happen around midnight, outside normal match hours.
 */
function getCairoOffset(year: number, month: number, day: number): string {
    const noonUtc = new Date(Date.UTC(year, month - 1, day, 12));
    const label =
        new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "longOffset" })
            .formatToParts(noonUtc)
            .find((part) => part.type === "timeZoneName")?.value ?? "";

    const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(label);
    if (!match) {
        throw new Error(`Unable to read the UTC offset for ${TIME_ZONE}: "${label}"`);
    }
    return `${match[1]}${match[2]}:${match[3]}`;
}

/**
 * Converts a fixture time ("today + dayOffset days at HH:mm Cairo time")
 * into a real ISO date-time with the correct Cairo offset.
 */
export function relativeToCairoISO(now: Date, dayOffset: number, time: string): ISODateTime {
    const today = getCairoDateParts(now);

    // Calendar arithmetic in UTC avoids local time zone and DST side effects.
    const target = new Date(Date.UTC(today.year, today.month - 1, today.day + dayOffset));
    const year = target.getUTCFullYear();
    const month = target.getUTCMonth() + 1;
    const day = target.getUTCDate();

    return `${year}-${pad2(month)}-${pad2(day)}T${time}:00${getCairoOffset(year, month, day)}`;
}

/**
 * Converts a Cairo wall time ("YYYY-MM-DDTHH:mm", as produced by
 * <input type="datetime-local">) into an ISO instant with the correct
 * Cairo offset for that day. Independent of the runtime's own time
 * zone — the previous toLocaleString round-trip silently stored the
 * wall time as UTC when the browser itself was in Africa/Cairo,
 * shifting dashboard-entered matches +2h (+3h in summer).
 */
export function cairoWallTimeToISO(value: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
    if (!match) return "";
    const [, year, month, day, hour, minute, second = "00"] = match;
    const offset = getCairoOffset(Number(year), Number(month), Number(day));
    return `${year}-${month}-${day}T${hour}:${minute}:${second}${offset}`;
}

/** Returns the Cairo calendar day of an instant as "YYYY-MM-DD". Handy for grouping by day. */
export function getCairoDateKey(input: Date | string): string {
    const { year, month, day } = getCairoDateParts(
        typeof input === "string" ? new Date(input) : input,
    );
    return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** The calendar year of an instant as seen in Cairo (footer copyright). */
export function getCairoYear(date: Date): number {
    return getCairoDateParts(date).year;
}

/** "2026" in the start year, "2026–2027" once Cairo's year moves past it. */
export function copyrightYearLabel(startYear: number, currentYear: number): string {
    return currentYear > startYear ? `${startYear}–${currentYear}` : String(startYear);
}
