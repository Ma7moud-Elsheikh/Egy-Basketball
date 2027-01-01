// Schema check: compares the live database against the latest Drizzle
// snapshot (tables + columns) and reports what is missing. Read-only,
// prints names only — never data, never the connection string.
//
//   npm run db:check            (needs DATABASE_URL in .env.local)
//   npm run db:check -- --dry-run   (offline: expected shape only)

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { sql } from "drizzle-orm";

import { getDb } from "../src/db/index";

type Snapshot = {
    tables: Record<string, { name: string; columns: Record<string, { name: string }> }>;
};

function latestSnapshot(): { file: string; expected: Map<string, Set<string>> } {
    const dir = join(process.cwd(), "drizzle/meta");
    const files = readdirSync(dir)
        .filter((f) => f.endsWith("_snapshot.json"))
        .sort();
    const file = files[files.length - 1];
    const snapshot = JSON.parse(readFileSync(join(dir, file), "utf8")) as Snapshot;
    const expected = new Map<string, Set<string>>();
    for (const table of Object.values(snapshot.tables)) {
        expected.set(table.name, new Set(Object.values(table.columns).map((c) => c.name)));
    }
    return { file, expected };
}

async function main() {
    const { file, expected } = latestSnapshot();
    const columnCount = [...expected.values()].reduce((a, s) => a + s.size, 0);
    console.log(`Expected schema (${file}): ${expected.size} tables, ${columnCount} columns.`);
    if (process.argv.includes("--dry-run")) {
        console.log("Dry run: no database connection made. PASS");
        return;
    }
    const result = (await getDb().execute(sql`
        SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public'
    `)) as unknown as { rows: { table_name: string; column_name: string }[] };
    const actual = new Map<string, Set<string>>();
    for (const row of result.rows) {
        if (!actual.has(row.table_name)) actual.set(row.table_name, new Set());
        actual.get(row.table_name)!.add(row.column_name);
    }
    let problems = 0;
    for (const [table, columns] of expected) {
        const live = actual.get(table);
        if (!live) {
            console.log(`  MISSING TABLE ${table}`);
            problems++;
            continue;
        }
        for (const column of columns) {
            if (!live.has(column)) {
                console.log(`  MISSING COLUMN ${table}.${column}`);
                problems++;
            }
        }
    }
    if (problems > 0) {
        console.log(`Schema check FAILED: ${problems} missing item(s). Run npm run db:migrate.`);
        process.exit(1);
    }
    console.log("Schema check PASS — live database matches the migrations.");
}

main().catch((error: unknown) => {
    console.error("Schema check failed:", error instanceof Error ? error.name : "UnknownError");
    process.exit(1);
});
