// Hard-purge registration rows past the retention policy, or erase
// one record on a deletion request (docs/DATA_RETENTION.md).
//
//   npm run db:purge-registrations                  # dry-run: counts only
//   npm run db:purge-registrations -- --apply --confirm-purge
//   npm run db:purge-registrations -- --erase academy:<id> --apply --confirm-purge
//
// Dry-run is the default and deletes nothing. Applying requires BOTH
// flags so a scheduled/manual run can never hard-delete by accident.
// Only counts and ids are printed — never names or phone numbers.
// Each applied run writes an audit entry with no personal data.
// Schedule it (e.g. weekly) on the owner's infrastructure; nothing
// here runs by itself.

import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, lt } from "drizzle-orm";

import { getDb, hasDatabaseUrl } from "../src/db/index";
import {
    academyRequests,
    auditLog,
    generalRegistrations,
    opportunityPosts,
    playRegistrations,
} from "../src/db/schema";
import { retentionCutoffs } from "../src/lib/server/registration-retention";

const TABLES = {
    academy: academyRequests,
    opportunities: opportunityPosts,
    play: playRegistrations,
    general: generalRegistrations,
} as const;
type Collection = keyof typeof TABLES;

async function main(): Promise<void> {
    const args = process.argv.slice(2);
    const apply = args.includes("--apply") && args.includes("--confirm-purge");
    const eraseArg = args.find((arg) => arg.startsWith("--erase="))?.slice("--erase=".length);

    if (!hasDatabaseUrl()) {
        console.error("DATABASE_URL is not set; nothing to purge.");
        process.exit(1);
    }
    const db = getDb();
    const now = new Date();
    const cutoffs = retentionCutoffs(now);

    if (eraseArg) {
        const [collection, id] = eraseArg.split(":", 2) as [Collection, string];
        const table = TABLES[collection];
        if (!table || !id) {
            console.error("Usage: --erase=<academy|opportunities|play|general>:<id>");
            process.exit(1);
        }
        const rows = await db.select({ id: table.id }).from(table).where(eq(table.id, id)).limit(1);
        console.log(`Erase ${collection}/${id}: ${rows.length ? "found" : "not found"}`);
        if (!apply || rows.length === 0) {
            console.log(apply ? "Nothing erased." : "Dry-run: nothing erased.");
            return;
        }
        await db.delete(table).where(eq(table.id, id));
        await db.insert(auditLog).values({
            id: randomUUID(),
            action: "delete",
            collection: `registrations:${collection}`,
            entityId: id,
            actorLabel: "purge-script",
            label: "محو نهائي لتسجيل بناءً على طلب حذف",
        });
        console.log("Erased and audited.");
        return;
    }

    let total = 0;
    for (const [collection, table] of Object.entries(TABLES) as [
        Collection,
        (typeof TABLES)[Collection],
    ][]) {
        const softDeleted = await db
            .select({ id: table.id })
            .from(table)
            .where(and(isNotNull(table.deletedAt), lt(table.deletedAt, cutoffs.softDeletedBefore)));
        const rejected = await db
            .select({ id: table.id })
            .from(table)
            .where(and(eq(table.status, "rejected"), lt(table.updatedAt, cutoffs.rejectedBefore)));
        const ids = [...new Set([...softDeleted, ...rejected].map((row) => row.id))];
        total += ids.length;
        console.log(
            `${collection}: ${ids.length} eligible (${softDeleted.length} soft-deleted past retention, ${rejected.length} rejected past retention)`,
        );
        if (apply) {
            for (const id of ids) {
                await db.delete(table).where(eq(table.id, id));
            }
        }
    }
    if (apply && total > 0) {
        await db.insert(auditLog).values({
            id: randomUUID(),
            action: "delete",
            collection: "registrations:retention-purge",
            entityId: null,
            actorLabel: "purge-script",
            label: `محو نهائي مجدول حسب سياسة الاحتفاظ (${total} سجل)`,
        });
    }
    console.log(
        apply
            ? `Purged ${total} row(s).`
            : `Dry-run: ${total} row(s) would be purged. Re-run with --apply --confirm-purge to delete.`,
    );
}

main().catch((error: unknown) => {
    console.error("Purge failed:", error instanceof Error ? error.name : "UnknownError");
    process.exit(1);
});
