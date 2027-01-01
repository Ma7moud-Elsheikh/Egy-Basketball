// Compresses the site's images IN PLACE (same path, same format, same
// content) so the originals served with images.unoptimized stop
// burning Vercel bandwidth: the brand logo alone was 389 KB on every
// page and a news page could pass 2 MB of images.
//
// Run with: npm run compress-images            (apply)
//           node scripts/compress-images.mjs --dry-run   (report only)
//
// Rules (stage 2 limits work, 2026-12-31):
// - Dimensions are capped at what the UI can actually display, with
//   retina headroom: logos render at 80–160px (cap 512), news images
//   at up to 800px wide in the article (cap 1024), banners/zones/
//   services inside the 1280px container (cap 1280), the brand logo
//   at 480 (the OG image draws it
//   420px wide; the header shows it ~60px).
// - Re-encode: JPEG quality 80 (mozjpeg), WebP quality 80, PNG
//   palette-quantized at quality 90 (logos are flat colour; visually
//   indistinguishable in side-by-side checks, ~10x smaller).
// - A file is replaced ONLY when the result is at least 5% smaller,
//   so re-running is idempotent and never degrades an already-tight
//   file for a trivial gain. Nothing is deleted, renamed, or
//   converted between formats, so every reference stays valid.
// - EXIF/metadata is stripped (sharp default) after auto-orienting.
//   Animated images are skipped untouched.
//
// New uploads through the dashboard (Vercel Blob) are NOT covered by
// this script; keep them reasonably sized at upload time.

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");

const LOGO_DIRS = [
    "public/images/clubs",
    "public/images/teams",
    "public/images/tournaments",
    "public/images/generated/clubs",
    "public/images/generated/teams",
    "public/images/generated/competitions",
];
const NEWS_DIRS = [
    "public/images/news",
    "public/images/news-banners",
    "public/images/generated/news",
];

/** Max dimension (px) for a repo-relative image path. */
function capFor(relPath) {
    if (relPath === "src/assets/brand/logo.png") return 480;
    if (relPath === "src/app/icon.png") return 192;
    if (relPath === "src/app/apple-icon.png") return 180;
    if (relPath.startsWith("src/assets/images/")) return 1920;
    if (LOGO_DIRS.some((dir) => relPath.startsWith(`${dir}/`))) return 512;
    if (NEWS_DIRS.some((dir) => relPath.startsWith(`${dir}/`))) return 1024;
    return 1280;
}

function collect(dir) {
    const out = [];
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) out.push(...collect(rel));
        else if (/\.(png|jpe?g|webp)$/i.test(entry.name)) out.push(rel);
    }
    return out;
}

const files = [
    "src/assets/brand/logo.png",
    "src/app/icon.png",
    "src/app/apple-icon.png",
    ...collect("src/assets/images"),
    ...collect("public/images"),
];

let beforeTotal = 0;
let afterTotal = 0;
let changed = 0;
let skipped = 0;
const byDir = new Map();

for (const rel of files) {
    const abs = join(root, rel);
    const before = statSync(abs).size;
    beforeTotal += before;
    const dir = dirname(rel);
    const bucket = byDir.get(dir) ?? { before: 0, after: 0, changed: 0, files: 0 };
    bucket.before += before;
    bucket.files += 1;
    byDir.set(dir, bucket);

    const input = readFileSync(abs);
    const meta = await sharp(input).metadata();
    if ((meta.pages ?? 1) > 1) {
        skipped += 1;
        afterTotal += before;
        bucket.after += before;
        continue;
    }
    const cap = capFor(rel);
    let image = sharp(input)
        .rotate()
        .resize({ width: cap, height: cap, fit: "inside", withoutEnlargement: true });
    const ext = extname(rel).toLowerCase();
    if (ext === ".png") image = image.png({ palette: true, quality: 90, compressionLevel: 9 });
    else if (ext === ".webp") image = image.webp({ quality: 80 });
    else image = image.jpeg({ quality: 80, mozjpeg: true });
    const output = await image.toBuffer();

    if (output.length < before * 0.95) {
        changed += 1;
        bucket.changed += 1;
        afterTotal += output.length;
        bucket.after += output.length;
        if (!dryRun) writeFileSync(abs, output);
    } else {
        afterTotal += before;
        bucket.after += before;
    }
}

const mb = (bytes) => `${(bytes / 1048576).toFixed(2)} MB`;
console.log(`${dryRun ? "[dry-run] " : ""}${files.length} images, ${changed} compressed, ${skipped} animated skipped`);
for (const [dir, bucket] of [...byDir.entries()].sort((a, b) => b[1].before - a[1].before)) {
    if (bucket.changed === 0) continue;
    console.log(
        `  ${relative(".", dir)}: ${bucket.files} files, ${bucket.changed} changed, ${mb(bucket.before)} -> ${mb(bucket.after)}`,
    );
}
console.log(`TOTAL: ${mb(beforeTotal)} -> ${mb(afterTotal)} (saved ${mb(beforeTotal - afterTotal)})`);
