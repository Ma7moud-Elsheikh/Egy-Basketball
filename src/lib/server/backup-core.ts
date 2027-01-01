// Pure backup format helpers (no DB / fs imports, unit tested).
//
// A backup is one JSON document: every app table's rows plus a SHA-256
// checksum over the canonical tables payload, so a truncated or edited
// file is detected before restore touches anything. Backups contain
// registration data (minors included): treat the file as sensitive,
// keep it out of git (backups/ is gitignored), never send it in chat.

import { createHash } from "node:crypto";

export type BackupDocument = {
    version: 1;
    createdAt: string;
    /** Table name -> rows (plain JSON objects as returned by Postgres). */
    tables: Record<string, Record<string, unknown>[]>;
    counts: Record<string, number>;
    checksum: string;
};

function canonicalTables(tables: BackupDocument["tables"]): string {
    const sorted: Record<string, unknown> = {};
    for (const name of Object.keys(tables).sort()) {
        sorted[name] = tables[name];
    }
    return JSON.stringify(sorted);
}

export function backupChecksum(tables: BackupDocument["tables"]): string {
    return createHash("sha256").update(canonicalTables(tables), "utf8").digest("hex");
}

export function buildBackup(
    tables: BackupDocument["tables"],
    createdAt: string = new Date().toISOString(),
): BackupDocument {
    const counts: Record<string, number> = {};
    for (const [name, rows] of Object.entries(tables)) counts[name] = rows.length;
    return { version: 1, createdAt, tables, counts, checksum: backupChecksum(tables) };
}

export type BackupValidation =
    { ok: true; document: BackupDocument } | { ok: false; error: string };

const TABLE_NAME = /^[a-z][a-z0-9_]*$/;

export function validateBackup(raw: unknown): BackupValidation {
    if (typeof raw !== "object" || raw === null) {
        return { ok: false, error: "ملف النسخة الاحتياطية ليس كائن JSON صالحًا." };
    }
    const doc = raw as Partial<BackupDocument>;
    if (doc.version !== 1 || typeof doc.createdAt !== "string") {
        return { ok: false, error: "إصدار ملف النسخة الاحتياطية غير مدعوم." };
    }
    if (typeof doc.tables !== "object" || doc.tables === null || Array.isArray(doc.tables)) {
        return { ok: false, error: "ملف النسخة الاحتياطية لا يحتوي جداول." };
    }
    for (const [name, rows] of Object.entries(doc.tables)) {
        if (!TABLE_NAME.test(name)) {
            return { ok: false, error: `اسم جدول غير صالح في النسخة: ${name}` };
        }
        if (!Array.isArray(rows) || rows.some((r) => typeof r !== "object" || r === null)) {
            return { ok: false, error: `صفوف الجدول ${name} غير صالحة.` };
        }
    }
    if (typeof doc.checksum !== "string" || doc.checksum !== backupChecksum(doc.tables)) {
        return {
            ok: false,
            error: "بصمة النسخة الاحتياطية لا تطابق محتواها — الملف تالف أو معدّل، والاسترجاع مرفوض.",
        };
    }
    return { ok: true, document: doc as BackupDocument };
}

/** Tables that must never be restored over / truncated blindly. */
export const BACKUP_EXCLUDED_TABLES = new Set(["__drizzle_migrations"]);
