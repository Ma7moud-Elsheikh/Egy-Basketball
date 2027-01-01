// Prepares the website images from the original design files.
// Run with: npm run prepare-images
//
// Put the original files in the "design-source" folder at the project root.
// The script writes optimized copies into src/ (it never changes the originals).

import { existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = join(root, "design-source");
const EXTENSIONS = ["png", "jpg", "jpeg", "webp"];

// `transparent: true` means the original is expected to have a real transparent background.
const jobs = [
    // 480px: the OG image draws the logo 420px wide, the header ~60px.
    // (Was 800px/389 KB served on every page; stage 2 limits work.)
    { name: "logo", output: "src/assets/brand/logo.png", format: "png", width: 480, transparent: true },
    {
        name: "icon-transparent",
        output: "src/app/icon.png",
        format: "png",
        width: 192,
        height: 192,
        fit: "contain",
        transparent: true,
    },
    {
        name: "icon-solid",
        output: "src/app/apple-icon.png",
        format: "png",
        width: 180,
        height: 180,
        fit: "cover",
    },
    { name: "hero", output: "src/assets/images/hero.webp", format: "webp", width: 1920, quality: 80 },
    { name: "banner", output: "src/assets/images/banner.webp", format: "webp", width: 1920, quality: 80 },
    {
        name: "banner-court",
        output: "src/assets/images/banner-court.webp",
        format: "webp",
        width: 1920,
        quality: 80,
    },
    {
        name: "banner-arena",
        output: "src/assets/images/banner-arena.webp",
        format: "webp",
        width: 1920,
        quality: 80,
    },
];

function findSource(name) {
    for (const extension of EXTENSIONS) {
        const file = join(sourceDir, `${name}.${extension}`);
        if (existsSync(file)) return file;
    }
    return null;
}

const kilobytes = (file) => `${Math.round(statSync(file).size / 1024)} KB`;

let missing = 0;
const warnings = [];

for (const job of jobs) {
    const input = findSource(job.name);

    if (!input) {
        console.log(`  - ${job.name}: NOT FOUND in design-source (skipped)`);
        missing += 1;
        continue;
    }

    const original = await sharp(input).metadata();

    if (job.transparent && !original.hasAlpha) {
        warnings.push(`${job.name}: the file has NO transparency. It will show a solid background on the site.`);
    }
    if (original.width && job.width && original.width < job.width) {
        warnings.push(
            `${job.name}: the original is only ${original.width}px wide (${job.width}px is recommended). It will not be enlarged.`,
        );
    }

    const output = join(root, job.output);
    mkdirSync(dirname(output), { recursive: true });

    let image = sharp(input).resize({
        width: job.width,
        height: job.height,
        fit: job.fit ?? "inside",
        // Only the icons are forced to an exact size. Everything else is never enlarged.
        withoutEnlargement: job.height === undefined,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
    });

    image =
        job.format === "webp"
            ? image.webp({ quality: job.quality ?? 80 })
            : image.png({ palette: true, quality: 90, compressionLevel: 9 });

    await image.toFile(output);

    const result = await sharp(output).metadata();
    console.log(
        `  + ${job.name} -> ${job.output} (${result.width}x${result.height}, ${kilobytes(output)})`,
    );
}

if (warnings.length > 0) {
    console.log("\nWarnings:");
    for (const warning of warnings) console.log(`  ! ${warning}`);
}

if (missing > 0) {
    console.log(`\n${missing} file(s) were missing. Add them to design-source and run the command again.`);
    process.exitCode = 1;
} else {
    console.log("\nAll images are ready.");
}
