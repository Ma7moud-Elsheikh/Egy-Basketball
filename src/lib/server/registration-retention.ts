// Registration retention & erasure policy (Stage 3, 2026-12-31).
//
// Soft delete alone meant minors' registration data lived in Neon
// forever. The policy (docs/DATA_RETENTION.md):
//
//   - soft-deleted rows are HARD-purged after 90 days;
//   - rejected rows are HARD-purged after 180 days untouched;
//   - a deletion/erasure request is honoured immediately from the
//     dashboard (purge) or by script (--erase), with an audit entry
//     that carries no personal data;
//   - everything else is kept only while needed for the review and
//     contact purpose, reviewed by the owner (periods are the
//     owner's to confirm — see the doc).
//
// Pure helpers here; scripts/db-purge-registrations.ts executes them
// (dry-run by default, explicit --apply --confirm-purge to delete).

export const SOFT_DELETED_RETENTION_DAYS = 90;
export const REJECTED_RETENTION_DAYS = 180;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RetentionCutoffs {
    /** Soft-deleted before this instant -> hard purge. */
    softDeletedBefore: Date;
    /** Rejected and untouched since before this instant -> hard purge. */
    rejectedBefore: Date;
}

export function retentionCutoffs(now: Date = new Date()): RetentionCutoffs {
    return {
        softDeletedBefore: new Date(now.getTime() - SOFT_DELETED_RETENTION_DAYS * DAY_MS),
        rejectedBefore: new Date(now.getTime() - REJECTED_RETENTION_DAYS * DAY_MS),
    };
}

export function isPurgeEligible(
    row: { deletedAt: Date | null; status?: string | null; updatedAt: Date },
    now: Date = new Date(),
): boolean {
    const cutoffs = retentionCutoffs(now);
    if (row.deletedAt && row.deletedAt < cutoffs.softDeletedBefore) return true;
    if (row.status === "rejected" && row.updatedAt < cutoffs.rejectedBefore) return true;
    return false;
}
