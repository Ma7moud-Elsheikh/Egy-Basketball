// Restore a backup file created by db:backup. DESTRUCTIVE: truncates
// every table in the backup and re-inserts its rows atomically.
//
//   npm run db:restore -- --file backups/backup-<timestamp>.json --confirm-restore
//   npm run db:restore -- --file backups/backup-<timestamp>.json --dry-run
//
// Guards: checksum must match, --confirm-restore is required, and a
// pre-restore backup of the CURRENT database is written first. Prefer
// Neon's own point-in-time restore / branching when the account plan
// offers it — this script is the portable fallback.

import { readFileSync } from "node:fs";

import { validateBackup } from "../src/lib/server/backup-core";
import { backupToFile, restoreDatabase } from "./lib/db-backup-lib";

async function main() {
    const args = process.argv.slice(2);
    const fileIndex = args.indexOf("--file");
    const file = fileIndex >= 0 ? args[fileIndex + 1] : undefined;
    if (!file) {
        console.error("Usage: npm run db:restore -- --file <backup.json> --confirm-restore");
        process.exit(1);
    }
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    const validation = validateBackup(parsed);
    if (!validation.ok) {
        console.error(`Restore refused: ${validation.error}`);
        process.exit(1);
    }
    const document = validation.document;
    const total = Object.values(document.counts).reduce((a, b) => a + b, 0);
    console.log(
        `Backup ${file}: created ${document.createdAt}, ${Object.keys(document.tables).length} tables, ${total} rows, checksum OK.`,
    );
    if (args.includes("--dry-run")) {
        console.log("Dry run: nothing was written. PASS");
        return;
    }
    if (!args.includes("--confirm-restore")) {
        console.error(
            "Refusing to restore without --confirm-restore. This truncates and replaces the listed tables.",
        );
        process.exit(1);
    }
    await backupToFile("pre-restore");
    await restoreDatabase(document);
    console.log("Restore complete (atomic batch). Verify with /api/health and the dashboard.");
}

main().catch((error: unknown) => {
    console.error(
        "Restore failed (database untouched if the batch rolled back):",
        error instanceof Error ? error.name : "UnknownError",
    );
    process.exit(1);
});
