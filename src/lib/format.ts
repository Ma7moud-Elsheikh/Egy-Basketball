import { siteConfig } from "@/config/site";
import type { ISODateTime } from "@/types";

// Date, time and number formatting in the Cairo time zone with Western digits (0-9).
// Formatters are created once because building them is relatively expensive.
// Parsing a given ISO string is deterministic, so it is safe with Cache Components.

const { formatLocale, timeZone } = siteConfig;

const timeFormatter = new Intl.DateTimeFormat(formatLocale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
});

const fullDateFormatter = new Intl.DateTimeFormat(formatLocale, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
});

const shortDateFormatter = new Intl.DateTimeFormat(formatLocale, {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
});

const dayMonthFormatter = new Intl.DateTimeFormat(formatLocale, {
    timeZone,
    day: "numeric",
    month: "long",
});

const numberFormatter = new Intl.NumberFormat(formatLocale);

/** Example: "06:30 م" */
export function formatMatchTime(iso: ISODateTime): string {
    return timeFormatter.format(new Date(iso));
}

/** Example: "الاثنين، 14 سبتمبر 2026" */
export function formatFullDate(iso: ISODateTime): string {
    return fullDateFormatter.format(new Date(iso));
}

/** Example: "14 سبتمبر 2026" */
export function formatShortDate(iso: ISODateTime): string {
    return shortDateFormatter.format(new Date(iso));
}

/** Example: "14 سبتمبر" */
export function formatDayMonth(iso: ISODateTime): string {
    return dayMonthFormatter.format(new Date(iso));
}

/** A number with thousands separators and Western digits. Example: "1,200" */
export function formatNumber(value: number): string {
    return numberFormatter.format(value);
}
