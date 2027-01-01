// Real upload inspection (Stage 3 data integrity, 2026-12-31).
//
// The upload endpoint used to trust the client-declared MIME type: a
// renamed file of any content could be stored and published as an
// "image", and phone photos kept their EXIF/GPS metadata in the
// public Blob copy. This module sniffs the actual magic bytes,
// reads the pixel dimensions (decompression-bomb cap), and strips
// metadata segments/chunks per format without re-encoding:
//
//   JPEG  drop APP1 (EXIF/XMP), APP13 (Photoshop IRB), COM segments
//   PNG   drop eXIf, tEXt, iTXt, zTXt chunks
//   WebP  drop EXIF and XMP chunks, clear the VP8X feature flags
//   GIF   drop comment and plain-text extensions
//
// Pure byte logic, unit tested with hand-built fixtures. SERVER ONLY
// by convention (imported by the upload route); no secrets here.

export type ImageKind = "png" | "jpeg" | "webp" | "gif";

export const IMAGE_CONTENT_TYPES: Record<ImageKind, string> = {
    png: "image/png",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
};

export const IMAGE_EXTENSIONS: Record<ImageKind, string> = {
    png: "png",
    jpeg: "jpg",
    webp: "webp",
    gif: "gif",
};

/** Dimension caps: a 5 MB file must not decode to a gigapixel canvas. */
export const MAX_IMAGE_DIMENSION = 8000;
export const MAX_IMAGE_PIXELS = 40_000_000;

export type InspectedImage = {
    kind: ImageKind;
    width: number | null;
    height: number | null;
    /** Metadata-stripped bytes, safe to store and publish. */
    bytes: Uint8Array;
};

export type InspectResult = { ok: true; image: InspectedImage } | { ok: false; error: string };

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
    return signature.every((byte, index) => bytes[index] === byte);
}

export function sniffImageKind(bytes: Uint8Array): ImageKind | null {
    if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
    if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
    if (
        bytes.length >= 12 &&
        startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && // RIFF
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50 // WEBP
    ) {
        return "webp";
    }
    if (
        bytes.length >= 6 &&
        bytes[0] === 0x47 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 && // GIF
        bytes[3] === 0x38 &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) &&
        bytes[5] === 0x61
    ) {
        return "gif";
    }
    return null;
}

function u16be(bytes: Uint8Array, offset: number): number {
    return (bytes[offset] << 8) | bytes[offset + 1];
}
function u16le(bytes: Uint8Array, offset: number): number {
    return bytes[offset] | (bytes[offset + 1] << 8);
}
function u32be(bytes: Uint8Array, offset: number): number {
    return (
        bytes[offset] * 0x1000000 +
        ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])
    );
}
function u32le(bytes: Uint8Array, offset: number): number {
    return (
        (bytes[offset] |
            (bytes[offset + 1] << 8) |
            (bytes[offset + 2] << 16) |
            (bytes[offset + 3] << 24)) >>>
        0
    );
}
function ascii(bytes: Uint8Array, offset: number, length: number): string {
    return String.fromCharCode(...bytes.subarray(offset, offset + length));
}
function concat(parts: Uint8Array[]): Uint8Array {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
        out.set(part, offset);
        offset += part.length;
    }
    return out;
}

// ---------------------------------------------------------------------------
// JPEG: walk marker segments until SOS; entropy data after SOS is kept
// verbatim. SOF0/SOF2 carry the dimensions.
// ---------------------------------------------------------------------------

const JPEG_DROP_MARKERS = new Set([0xe1, 0xed, 0xfe]); // APP1, APP13, COM

function inspectJpeg(bytes: Uint8Array): InspectedImage | null {
    const parts: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
    let width: number | null = null;
    let height: number | null = null;
    let offset = 2;
    while (offset + 4 <= bytes.length) {
        if (bytes[offset] !== 0xff) return null;
        const marker = bytes[offset + 1];
        if (marker === 0xda) {
            // SOS: the rest is entropy-coded data, kept as-is.
            parts.push(bytes.subarray(offset));
            return { kind: "jpeg", width, height, bytes: concat(parts) };
        }
        if (marker === 0xd9) {
            parts.push(bytes.subarray(offset, offset + 2));
            return { kind: "jpeg", width, height, bytes: concat(parts) };
        }
        const length = u16be(bytes, offset + 2);
        if (length < 2 || offset + 2 + length > bytes.length) return null;
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
            height = u16be(bytes, offset + 5);
            width = u16be(bytes, offset + 7);
        }
        if (!JPEG_DROP_MARKERS.has(marker)) {
            parts.push(bytes.subarray(offset, offset + 2 + length));
        }
        offset += 2 + length;
    }
    return null;
}

// ---------------------------------------------------------------------------
// PNG: 8-byte signature, then length/type/data/CRC chunks.
// ---------------------------------------------------------------------------

const PNG_DROP_CHUNKS = new Set(["eXIf", "tEXt", "iTXt", "zTXt"]);

function inspectPng(bytes: Uint8Array): InspectedImage | null {
    const parts: Uint8Array[] = [bytes.subarray(0, 8)];
    let width: number | null = null;
    let height: number | null = null;
    let offset = 8;
    let sawIend = false;
    while (offset + 12 <= bytes.length) {
        const length = u32be(bytes, offset);
        const type = ascii(bytes, offset + 4, 4);
        const chunkEnd = offset + 12 + length;
        if (chunkEnd > bytes.length) return null;
        if (type === "IHDR" && length >= 8) {
            width = u32be(bytes, offset + 8);
            height = u32be(bytes, offset + 12);
        }
        if (!PNG_DROP_CHUNKS.has(type)) {
            parts.push(bytes.subarray(offset, chunkEnd));
        }
        offset = chunkEnd;
        if (type === "IEND") {
            sawIend = true;
            break;
        }
    }
    if (!sawIend) return null;
    return { kind: "png", width, height, bytes: concat(parts) };
}

// ---------------------------------------------------------------------------
// WebP: RIFF container of FourCC chunks (even-aligned). VP8X flags byte
// advertises EXIF (0x08) / XMP (0x04); clear them when dropping chunks.
// ---------------------------------------------------------------------------

function inspectWebp(bytes: Uint8Array): InspectedImage | null {
    const parts: Uint8Array[] = [];
    let width: number | null = null;
    let height: number | null = null;
    let offset = 12;
    while (offset + 8 <= bytes.length) {
        const type = ascii(bytes, offset, 4);
        const length = u32le(bytes, offset + 4);
        const padded = length + (length % 2);
        const chunkEnd = offset + 8 + padded;
        if (chunkEnd > bytes.length) return null;
        const data = offset + 8;
        if (type === "VP8X" && length >= 10) {
            width = 1 + (bytes[data + 4] | (bytes[data + 5] << 8) | (bytes[data + 6] << 16));
            height = 1 + (bytes[data + 7] | (bytes[data + 8] << 8) | (bytes[data + 9] << 16));
            const chunk = new Uint8Array(bytes.subarray(offset, chunkEnd));
            chunk[8] &= ~(0x08 | 0x04); // EXIF + XMP flags off
            parts.push(chunk);
        } else if (type === "VP8 " && length >= 10) {
            width = u16le(bytes, data + 6) & 0x3fff;
            height = u16le(bytes, data + 8) & 0x3fff;
            parts.push(bytes.subarray(offset, chunkEnd));
        } else if (type === "VP8L" && length >= 5) {
            const bits =
                bytes[data + 1] |
                (bytes[data + 2] << 8) |
                (bytes[data + 3] << 16) |
                (bytes[data + 4] << 24);
            width = 1 + (bits & 0x3fff);
            height = 1 + ((bits >> 14) & 0x3fff);
            parts.push(bytes.subarray(offset, chunkEnd));
        } else if (type !== "EXIF" && type !== "XMP ") {
            parts.push(bytes.subarray(offset, chunkEnd));
        }
        offset = chunkEnd;
    }
    if (parts.length === 0) return null;
    const body = concat(parts);
    const header = new Uint8Array(12);
    header.set(bytes.subarray(0, 12));
    const riffSize = 4 + body.length;
    header[4] = riffSize & 0xff;
    header[5] = (riffSize >> 8) & 0xff;
    header[6] = (riffSize >> 16) & 0xff;
    header[7] = (riffSize >> 24) & 0xff;
    return { kind: "webp", width, height, bytes: concat([header, body]) };
}

// ---------------------------------------------------------------------------
// GIF: header + logical screen descriptor, then blocks. Comment (0xFE)
// and plain-text (0x01) extensions can carry arbitrary text; drop them.
// Graphic-control / application extensions are kept (animation timing,
// NETSCAPE looping) — they carry no personal metadata.
// ---------------------------------------------------------------------------

function gifSubBlocksEnd(bytes: Uint8Array, offset: number): number | null {
    let cursor = offset;
    while (cursor < bytes.length) {
        const size = bytes[cursor];
        cursor += 1;
        if (size === 0) return cursor;
        cursor += size;
        if (cursor > bytes.length) return null;
    }
    return null;
}

function inspectGif(bytes: Uint8Array): InspectedImage | null {
    if (bytes.length < 14) return null;
    const width = u16le(bytes, 6);
    const height = u16le(bytes, 8);
    const packed = bytes[10];
    let offset = 13;
    if (packed & 0x80) offset += 3 * 2 ** ((packed & 0x07) + 1);
    if (offset > bytes.length) return null;
    const parts: Uint8Array[] = [bytes.subarray(0, offset)];
    while (offset < bytes.length) {
        const introducer = bytes[offset];
        if (introducer === 0x3b) {
            parts.push(bytes.subarray(offset, offset + 1));
            return { kind: "gif", width, height, bytes: concat(parts) };
        }
        if (introducer === 0x21) {
            const label = bytes[offset + 1];
            const end = gifSubBlocksEnd(bytes, offset + 2);
            if (end === null) return null;
            if (label !== 0xfe && label !== 0x01) {
                parts.push(bytes.subarray(offset, end));
            }
            offset = end;
            continue;
        }
        if (introducer === 0x2c) {
            if (offset + 10 > bytes.length) return null;
            const imagePacked = bytes[offset + 9];
            let cursor = offset + 10;
            if (imagePacked & 0x80) cursor += 3 * 2 ** ((imagePacked & 0x07) + 1);
            cursor += 1; // LZW minimum code size
            const end = gifSubBlocksEnd(bytes, cursor);
            if (end === null) return null;
            parts.push(bytes.subarray(offset, end));
            offset = end;
            continue;
        }
        return null;
    }
    return null;
}

/**
 * Sniffs, dimension-checks and metadata-strips one uploaded image.
 * `declaredType` is the client MIME type: a mismatch with the real
 * bytes is refused, never silently corrected.
 */
export function inspectImage(bytes: Uint8Array, declaredType: string): InspectResult {
    const kind = sniffImageKind(bytes);
    if (!kind) {
        return {
            ok: false,
            error: "الملف ده مش صورة حقيقية (فحص محتوى الملف نفسه، مش اسمه). اختر صورة PNG أو JPG أو WebP أو GIF.",
        };
    }
    if (declaredType && declaredType !== IMAGE_CONTENT_TYPES[kind]) {
        return {
            ok: false,
            error: "نوع الصورة المعلن مش مطابق لمحتواها الفعلي، فاترفضت. احفظ الصورة بصيغتها الصحيحة وحاول تاني.",
        };
    }
    const image =
        kind === "jpeg"
            ? inspectJpeg(bytes)
            : kind === "png"
              ? inspectPng(bytes)
              : kind === "webp"
                ? inspectWebp(bytes)
                : inspectGif(bytes);
    if (!image) {
        return { ok: false, error: "الصورة تالفة أو غير مكتملة، فاترفضت. جرّب صورة تانية." };
    }
    if (
        image.width !== null &&
        image.height !== null &&
        (image.width > MAX_IMAGE_DIMENSION ||
            image.height > MAX_IMAGE_DIMENSION ||
            image.width * image.height > MAX_IMAGE_PIXELS)
    ) {
        return {
            ok: false,
            error: `أبعاد الصورة كبيرة جدًا (${image.width}×${image.height}). صغّرها وحاول تاني.`,
        };
    }
    return { ok: true, image };
}
