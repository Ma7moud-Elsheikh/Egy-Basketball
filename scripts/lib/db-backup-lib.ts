// Shared backup/restore implementation for the CLI scripts and the
// pre-reseed safety snapshot. Uses the same Neon HTTP driver as the
// app; DATABASE_URL comes from the environment only and is never
// printed. Backup files contain registration data — sensitive.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { sql } from "drizzle-orm";

import { getDb } from "../../src/db/index";
import {
    BACKUP_EXCLUDED_TABLES,
    buildBackup,
    type BackupDocument,
} from "../../src/lib/server/backup-core";

type Db = ReturnType<typeof getDb>;

async function listAppTables(db: Db): Promise<string[]> {
    const result = (await db.execute(sql`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
        ORDER BY table_name
    `)) as unknown as { rows: { table_name: string }[] };
    return result.rows.map((r) => r.table_name).filter((name) => !BACKUP_EXCLUDED_TABLES.has(name));
}

/** Dumps every app table (or the named subset) into a backup document. */
export async function dumpDatabase(onlyTables?: string[]): Promise<BackupDocument> {
    const db = getDb();
    const all = await listAppTables(db);
    const names = onlyTables ? all.filter((t) => onlyTables.includes(t)) : all;
    const tables: BackupDocument["tables"] = {};
    for (const name of names) {
        // Table names come from information_schema, never from input.
        const result = (await db.execute(sql.raw(`SELECT * FROM "${name}"`))) as unknown as {
            rows: Record<string, unknown>[];
        };
        tables[name] = result.rows;
    }
    return buildBackup(tables);
}

export function writeBackupFile(document: BackupDocument, label: string): string {
    const dir = join(process.cwd(), "backups");
    mkdirSync(dir, { recursive: true });
    const stamp = document.createdAt.replace(/[:.]/g, "-");
    const path = join(dir, `${label}-${stamp}.json`);
    // 0600: the file holds names/phones of registrants, minors included.
    writeFileSync(path, JSON.stringify(document), { mode: 0o600 });
    return path;
}

export async function backupToFile(label: string, onlyTables?: string[]): Promise<string> {
    const document = await dumpDatabase(onlyTables);
    const path = writeBackupFile(document, label);
    const total = Object.values(document.counts).reduce((a, b) => a + b, 0);
    console.log(
        `Backup written: ${path} (${Object.keys(document.tables).length} tables, ${total} rows, checksum ${document.checksum.slice(0, 12)}…)`,
    );
    return path;
}

/**
 * Restores a validated backup in ONE atomic batch: truncate every
 * table in the document (CASCADE for FK order) then re-insert rows via
 * jsonb_populate_recordset, chunked. Either everything lands or the
 * database is untouched. Callers must confirm explicitly and take a
 * pre-restore backup first (db-restore.ts does both).
 */
export async function restoreDatabase(document: BackupDocument): Promise<void> {
    const db = getDb();
    const names = Object.keys(document.tables).sort();
    const statements: unknown[] = [];
    if (names.length > 0) {
        statements.push(
            sql.raw(
                `TRUNCATE TABLE ${names.map((n) => `"${n}"`).join(", ")} RESTART IDENTITY CASCADE`,
            ),
        );
    }
    const CHUNK = 200;
    for (const name of names) {
        const rows = document.tables[name];
        for (let i = 0; i < rows.length; i += CHUNK) {
            const chunk = JSON.stringify(rows.slice(i, i + CHUNK));
            statements.push(
                sql`INSERT INTO ${sql.raw(`"${name}"`)} SELECT * FROM jsonb_populate_recordset(NULL::${sql.raw(`"${name}"`)}, ${chunk}::jsonb)`,
            );
        }
    }
    // drizzle neon-http batch = one transaction.
    await db.batch(statements as never);
}
