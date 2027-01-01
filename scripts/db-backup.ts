// Full database backup to backups/backup-<timestamp>.json (gitignored,
// mode 0600). Contains registration data — treat as sensitive, keep an
// off-machine copy, never send in chat or commit.
//
//   npm run db:backup
//
// Reads DATABASE_URL from .env.local (via the npm script env file).
// This pulls every row over the network: on the Neon free plan it
// counts against the monthly transfer quota, so run it deliberately
// (before migrations / reseeds / restores), not on a tight schedule.

import { backupToFile } from "./lib/db-backup-lib";

backupToFile("backup").catch((error: unknown) => {
    console.error("Backup failed:", error instanceof Error ? error.name : "UnknownError");
    process.exit(1);
});
