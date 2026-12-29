// Lazy Neon/Drizzle client. Used by the admin dashboard API
// (src/lib/admin/db-repository.ts) when DATABASE_URL is configured; the
// public site still reads the imported snapshot (src/lib/data/store.ts).
// DATABASE_URL is read from the environment only — never hardcode or log it.

import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "./schema";

/**
 * True when a database is configured. This is the dashboard's mode switch:
 * configured → reads/writes go to Neon; absent → the dashboard stays in
 * its local-overlay demo mode and says so in the UI.
 */
export function hasDatabaseUrl(env: Record<string, string | undefined> = process.env): boolean {
    return typeof env.DATABASE_URL === "string" && env.DATABASE_URL.trim() !== "";
}

export function getDb() {
    const url = process.env.DATABASE_URL;
    if (!url) {
        throw new Error("DATABASE_URL is not set. Put it in .env.local (never commit it).");
    }
    return drizzle(neon(url), { schema });
}

export type Db = ReturnType<typeof getDb>;
export { schema };
