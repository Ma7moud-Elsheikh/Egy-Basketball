import { io } from "next/cache";

// The pure Cairo date helpers live in cairo-time.ts, so they can be tested without Next.js.
// They are re-exported here, so the rest of the app keeps importing everything from "@/lib/time".
export { getCairoDateKey, relativeToCairoISO } from "./cairo-time";

/**
 * Returns the current time.
 *
 * With Cache Components enabled, Next.js requires `await io()` before the clock is read.
 * It marks the caller as request-time work, so any component that (indirectly) calls this
 * function must be rendered inside a <Suspense> boundary.
 */
export async function getNow(): Promise<Date> {
    await io();
    return new Date();
}
