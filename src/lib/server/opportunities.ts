// Public opportunities: approved opportunity_posts from Neon.
// Only public fields are selected — phone/email/contact details are
// dashboard-only and must never reach this query. Approving or
// rejecting in the dashboard revalidates OPPORTUNITIES_CACHE_TAG with
// { expire: 0 }, so an approved opportunity appears immediately.

import { cacheLife, cacheTag } from "next/cache";
import { and, desc, eq, isNull } from "drizzle-orm";

import { getDb, hasDatabaseUrl } from "@/db/index";
import { opportunityPosts } from "@/db/schema";
import { sanitizePublicText } from "@/lib/sanitize-public";

export const OPPORTUNITIES_CACHE_TAG = "public-opportunities";

/**
 * Cache lifetimes. Success revalidates daily: approving/rejecting
 * in the dashboard invalidates the tag with { expire: 0 }, so an
 * approved opportunity still appears immediately and the daily
 * revalidation is only a backstop — while keeping Neon transfer
 * inside the free allowance. A failed read retries after
 * 15 minutes, not 30 seconds: faster recovery is not worth
 * re-querying Neon up to 2,880 times a day while visitors see the
 * same empty list either way, and a dashboard approval after
 * recovery invalidates the tag and forces an immediate reload.
 */
export const OPPORTUNITIES_CACHE_LIFE = {
    stale: 300,
    revalidate: 86_400,
    expire: 604_800,
};
export const OPPORTUNITIES_RETRY_CACHE_LIFE = {
    stale: 300,
    revalidate: 900,
    expire: 3_600,
};

export type PublicOpportunity = {
    id: string;
    title: string;
    kind: string;
    governorate: string;
    description: string;
    submittedAt: string;
};

async function loadApprovedOpportunities(): Promise<PublicOpportunity[] | null> {
    if (!hasDatabaseUrl()) return null;
    if (process.env.NEXT_PHASE === "phase-production-build") return null;
    try {
        const rows = await getDb()
            .select({
                id: opportunityPosts.id,
                title: opportunityPosts.title,
                kind: opportunityPosts.kind,
                governorateLabel: opportunityPosts.governorateLabel,
                description: opportunityPosts.description,
                submittedAt: opportunityPosts.submittedAt,
            })
            .from(opportunityPosts)
            .where(and(eq(opportunityPosts.status, "approved"), isNull(opportunityPosts.deletedAt)))
            .orderBy(desc(opportunityPosts.submittedAt))
            .limit(100);
        // Free-text title/description are submitter-controlled: any
        // phone/email/WhatsApp link typed into them is stripped from
        // the public projection (the dashboard keeps the original
        // for review and warns the reviewer).
        return rows.map((row) => ({
            id: row.id,
            title: sanitizePublicText(row.title),
            kind: row.kind,
            governorate: row.governorateLabel ?? "",
            description: sanitizePublicText(row.description),
            submittedAt: row.submittedAt,
        }));
    } catch (error) {
        console.warn(
            "[opportunities] database read failed",
            error instanceof Error ? error.name : "UnknownError",
        );
        return null;
    }
}

export async function getApprovedOpportunities(): Promise<PublicOpportunity[]> {
    "use cache";
    cacheTag(OPPORTUNITIES_CACHE_TAG);
    const result = await loadApprovedOpportunities();
    if (result === null) {
        // Failure/absence must not be cached for a day, but the
        // retry is 15 minutes — see OPPORTUNITIES_RETRY_CACHE_LIFE.
        cacheLife({ ...OPPORTUNITIES_RETRY_CACHE_LIFE });
        return [];
    }
    cacheLife({ ...OPPORTUNITIES_CACHE_LIFE });
    return result;
}
