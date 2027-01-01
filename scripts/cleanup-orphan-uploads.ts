// Find (and optionally delete) uploaded Blob files that nothing
// references anymore — replaced logos/banners and deleted entities
// used to leave public files behind forever (Stage 3, 2026-12-31).
//
//   npm run cleanup-orphan-uploads                    # dry-run report
//   npm run cleanup-orphan-uploads -- --apply --confirm-cleanup
//
// A file counts as referenced when its URL appears in any live
// logo/image/banner field. Only uploads older than 7 days are
// eligible, so a just-uploaded image whose form has not been saved
// yet is never deleted. Dry-run is the default; applying needs BOTH
// flags. Requires BLOB_READ_WRITE_TOKEN + DATABASE_URL in .env.local
// (the client's own accounts — nothing is invented here).

import { eq, isNull } from "drizzle-orm";

import { getDb, hasDatabaseUrl } from "../src/db/index";
import {
    bannerOverrides,
    clubs,
    competitions,
    mediaAssets,
    newsArticles,
    teams,
    venues,
} from "../src/db/schema";

const MIN_AGE_DAYS = 7;

type BlobItem = { url: string; pathname: string; uploadedAt: string; size: number };

async function listBlobs(token: string): Promise<BlobItem[]> {
    const items: BlobItem[] = [];
    let cursor: string | undefined;
    do {
        const params = new URLSearchParams({ prefix: "uploads/", limit: "1000" });
        if (cursor) params.set("cursor", cursor);
        const response = await fetch(`https://blob.vercel-storage.com?${params}`, {
            headers: { authorization: `Bearer ${token}`, "x-api-version": "7" },
        });
        if (!response.ok) throw new Error(`Blob list failed: ${response.status}`);
        const payload = (await response.json()) as {
            blobs: BlobItem[];
            cursor?: string;
            hasMore?: boolean;
        };
        items.push(...payload.blobs);
        cursor = payload.hasMore ? payload.cursor : undefined;
    } while (cursor);
    return items;
}

async function referencedUrls(): Promise<Set<string>> {
    const db = getDb();
    const columns = [
        { table: clubs, column: clubs.logoUrl },
        { table: teams, column: teams.logoUrl },
        { table: competitions, column: competitions.logoUrl },
        { table: newsArticles, column: newsArticles.imageUrl },
        { table: venues, column: venues.imageUrl },
        { table: bannerOverrides, column: bannerOverrides.imageUrl },
    ] as const;
    const urls = new Set<string>();
    for (const { table, column } of columns) {
        const rows = await db.select({ url: column }).from(table).where(isNull(table.deletedAt));
        for (const row of rows) if (row.url) urls.add(row.url);
    }
    return urls;
}

async function main(): Promise<void> {
    const args = process.argv.slice(2);
    const apply = args.includes("--apply") && args.includes("--confirm-cleanup");
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) {
        console.error("BLOB_READ_WRITE_TOKEN is not set; nothing to clean.");
        process.exit(1);
    }
    if (!hasDatabaseUrl()) {
        console.error("DATABASE_URL is not set; cannot tell referenced from orphaned.");
        process.exit(1);
    }

    const [blobs, referenced] = await Promise.all([listBlobs(token), referencedUrls()]);
    const cutoff = Date.now() - MIN_AGE_DAYS * 24 * 60 * 60 * 1000;
    const orphans = blobs.filter(
        (blob) => !referenced.has(blob.url) && Date.parse(blob.uploadedAt) < cutoff,
    );
    const young = blobs.filter(
        (blob) => !referenced.has(blob.url) && Date.parse(blob.uploadedAt) >= cutoff,
    );
    console.log(
        `${blobs.length} uploads, ${referenced.size} referenced URLs, ` +
            `${orphans.length} orphaned older than ${MIN_AGE_DAYS} days, ` +
            `${young.length} unreferenced but too young to touch.`,
    );
    for (const orphan of orphans) {
        console.log(`  orphan: ${orphan.pathname} (${orphan.size} bytes, ${orphan.uploadedAt})`);
    }
    if (!apply) {
        console.log("Dry-run: nothing deleted. Re-run with --apply --confirm-cleanup.");
        return;
    }
    if (orphans.length === 0) {
        console.log("Nothing to delete.");
        return;
    }
    const response = await fetch("https://blob.vercel-storage.com/delete", {
        method: "POST",
        headers: {
            authorization: `Bearer ${token}`,
            "x-api-version": "7",
            "content-type": "application/json",
        },
        body: JSON.stringify({ urls: orphans.map((orphan) => orphan.url) }),
    });
    if (!response.ok) throw new Error(`Blob delete failed: ${response.status}`);
    // Registry rows for deleted files go too, so the registry only
    // ever lists files that exist.
    const db = getDb();
    for (const orphan of orphans) {
        await db.delete(mediaAssets).where(eq(mediaAssets.path, orphan.url));
    }
    console.log(`Deleted ${orphans.length} orphaned upload(s).`);
}

main().catch((error: unknown) => {
    console.error("Cleanup failed:", error instanceof Error ? error.name : "UnknownError");
    process.exit(1);
});
