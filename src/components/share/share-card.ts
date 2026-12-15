"use client";

import logoImage from "@/assets/brand/logo.png";

/**
 * Share-card image generation (1080×1350 PNG) drawn with the browser Canvas.
 *
 * Canvas is used on purpose: the browser shapes Arabic text correctly,
 * unlike server-side renderers (Satori/ImageResponse) which break Arabic
 * letter joining. Every text drawn here comes from the payload — nothing
 * is invented; the only fixed strings are the site name and small UI
 * labels such as «نتيجة مباراة».
 */

export type ShareCardPayload =
    | {
          kind: "result";
          competition: string;
          homeName: string;
          awayName: string;
          homeScore: number;
          awayScore: number;
          dateLabel: string;
      }
    | {
          kind: "upcoming";
          competition: string;
          homeName: string;
          awayName: string;
          dateLabel: string;
          timeLabel?: string;
      }
    | {
          kind: "today";
          dateLabel: string;
          /** At most the first 6 matches are drawn. `label` is e.g. a time or a score. */
          matches: { homeName: string; awayName: string; label: string }[];
      }
    | {
          kind: "leader";
          competition: string;
          groupLabel: string;
          /** Standings rows in order. Never labelled «بطل» — no champion is decided here. */
          rows: { rank: number; teamName: string; points: number }[];
      };

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;

/** Suggested file name for the generated PNG. */
export function shareCardFileName(payload: ShareCardPayload): string {
    return `egy-basketball-${payload.kind}.png`;
}

// Brand tokens, mirrored from src/app/globals.css.
const COLORS = {
    navy950: "#070d18",
    navy900: "#0b1220",
    navy800: "#121c2f",
    navy700: "#1b2842",
    brand: "#f26a1b",
    amber: "#ffb547",
    ink: "#f4f7fb",
    inkSoft: "#d3dbe8",
    inkMuted: "#b0bcd0",
} as const;

const WIDTH = SHARE_CARD_WIDTH;
const HEIGHT = SHARE_CARD_HEIGHT;
const MARGIN = 72;
const CONTENT_WIDTH = WIDTH - MARGIN * 2;
const CENTER_X = WIDTH / 2;
/** Panels must end above this line so the footer stays clear. */
const FOOTER_TOP = 1246;

type Fonts = { cairo: string; lalezar: string; oswald: string };

/**
 * The site fonts are loaded by next/font and exposed as CSS variables on
 * <body> (--font-cairo / --font-lalezar / --font-oswald). Read the real
 * family names from there so the canvas uses the same fonts as the page.
 */
async function resolveFonts(): Promise<Fonts> {
    const styles = getComputedStyle(document.body);
    const read = (variable: string, fallback: string) =>
        styles.getPropertyValue(variable).trim() || fallback;
    const fonts: Fonts = {
        cairo: read("--font-cairo", "system-ui, sans-serif"),
        lalezar: read("--font-lalezar", "system-ui, sans-serif"),
        oswald: read("--font-oswald", "system-ui, sans-serif"),
    };
    // Make sure the exact weights are loaded before measuring/drawing.
    // A failure here is not fatal: the browser falls back to a system font.
    try {
        await Promise.all([
            document.fonts.load(`400 60px ${fonts.lalezar}`, "كرة السلة"),
            document.fonts.load(`700 40px ${fonts.cairo}`, "كرة السلة"),
            document.fonts.load(`500 32px ${fonts.cairo}`, "كرة السلة"),
            document.fonts.load(`700 60px ${fonts.oswald}`, "EGY 0123456789"),
        ]);
    } catch {
        // Keep going with fallback fonts.
    }
    return fonts;
}

let logoPromise: Promise<HTMLImageElement | null> | null = null;

/** Loads the site logo once. Resolves to null if it fails — the card still draws. */
function loadLogo(): Promise<HTMLImageElement | null> {
    logoPromise ??= new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = logoImage.src;
    });
    return logoPromise;
}

function setFont(
    ctx: CanvasRenderingContext2D,
    weight: number,
    size: number,
    family: string,
): void {
    ctx.font = `${weight} ${size}px ${family}`;
}

/** Shortens text with «…» until it fits maxWidth at the current font. */
function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let trimmed = text.trimEnd();
    while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1).trimEnd();
    }
    return `${trimmed}…`;
}

type FitOptions = {
    weight: number;
    family: string;
    maxSize: number;
    minSize: number;
    maxWidth: number;
};

/**
 * Fits one line of text: shrinks the font from maxSize down to minSize,
 * then ellipsizes if it is still too wide. Sets ctx.font to the result.
 */
function fitSingleLine(
    ctx: CanvasRenderingContext2D,
    text: string,
    { weight, family, maxSize, minSize, maxWidth }: FitOptions,
): { text: string; size: number } {
    let size = maxSize;
    setFont(ctx, weight, size, family);
    while (size > minSize && ctx.measureText(text).width > maxWidth) {
        size -= 2;
        setFont(ctx, weight, size, family);
    }
    return { text: ellipsize(ctx, text, maxWidth), size };
}

/** Greedy word wrap into at most maxLines lines; the last line is ellipsized if needed. */
function wrapLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines: number,
): string[] {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [""];
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (current && ctx.measureText(candidate).width > maxWidth) {
            lines.push(current);
            current = word;
            if (lines.length === maxLines) break;
        } else {
            current = candidate;
        }
    }
    if (lines.length < maxLines) {
        lines.push(current);
    } else {
        // Everything left over collapses into the last line, ellipsized.
        const consumed = lines.join(" ").split(/\s+/).length;
        const rest = words.slice(consumed).join(" ");
        lines[maxLines - 1] = ellipsize(ctx, `${lines[maxLines - 1]} ${rest}`, maxWidth);
    }
    return lines.map((line) => ellipsize(ctx, line, maxWidth));
}

function roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
): void {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.arcTo(x + width, y, x + width, y + r, r);
    ctx.lineTo(x + width, y + height - r);
    ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
    ctx.lineTo(x + r, y + height);
    ctx.arcTo(x, y + height, x, y + height - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
}

function drawBackground(ctx: CanvasRenderingContext2D): void {
    const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, COLORS.navy900);
    gradient.addColorStop(0.45, "#101a2e");
    gradient.addColorStop(0.78, "#171426");
    gradient.addColorStop(1, "#211510");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Soft glows, echoing the page background in globals.css.
    const glow = (x: number, y: number, radius: number, color: string) => {
        const radial = ctx.createRadialGradient(x, y, 0, x, y, radius);
        radial.addColorStop(0, color);
        radial.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = radial;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    glow(WIDTH * 0.92, 0, 620, "rgba(242,106,27,0.26)");
    glow(0, HEIGHT * 0.4, 520, "rgba(59,130,246,0.13)");
    glow(WIDTH, HEIGHT, 640, "rgba(242,106,27,0.2)");

    // Faint basketball outlines in the corners.
    const ball = (cx: number, cy: number, r: number, stroke: string) => {
        ctx.save();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - r, cy);
        ctx.lineTo(cx + r, cy);
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx, cy + r);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cx, cy, r * 0.45, r, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    };
    ball(WIDTH + 40, HEIGHT - 120, 330, "rgba(255,255,255,0.055)");
    ball(-70, 430, 250, "rgba(242,106,27,0.09)");

    // Brand bars, top and bottom.
    const bar = ctx.createLinearGradient(0, 0, WIDTH, 0);
    bar.addColorStop(0, COLORS.brand);
    bar.addColorStop(0.55, COLORS.amber);
    bar.addColorStop(1, COLORS.brand);
    ctx.fillStyle = bar;
    ctx.fillRect(0, 0, WIDTH, 14);
    ctx.fillRect(0, HEIGHT - 14, WIDTH, 14);
}

function drawHeader(
    ctx: CanvasRenderingContext2D,
    fonts: Fonts,
    logo: HTMLImageElement | null,
    kicker: string,
): void {
    ctx.textBaseline = "middle";

    if (logo) {
        const logoHeight = 118;
        const logoWidth = (logo.naturalWidth / logo.naturalHeight) * logoHeight;
        ctx.save();
        // Faint white glow, same trick as the site header, so the dark
        // navy parts of the logo stay visible on the dark background.
        ctx.shadowColor = "rgba(255,255,255,0.55)";
        ctx.shadowBlur = 3;
        ctx.drawImage(logo, CENTER_X - logoWidth / 2, 46, logoWidth, logoHeight);
        ctx.restore();
    }

    // Wordmark: EGY in ink, BASKETBALL in brand orange, always LTR.
    ctx.save();
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    setFont(ctx, 700, 52, fonts.oswald);
    const egy = "EGY ";
    const basketball = "BASKETBALL";
    const totalWidth = ctx.measureText(egy).width + ctx.measureText(basketball).width;
    const startX = CENTER_X - totalWidth / 2;
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(egy, startX, 206);
    ctx.fillStyle = COLORS.brand;
    ctx.fillText(basketball, startX + ctx.measureText(egy).width, 206);
    ctx.restore();

    // Small brand divider under the wordmark.
    ctx.fillStyle = COLORS.brand;
    roundRectPath(ctx, CENTER_X - 60, 244, 120, 6, 3);
    ctx.fill();

    // Kicker pill (UI label for the card kind).
    ctx.save();
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    setFont(ctx, 700, 30, fonts.cairo);
    const pillWidth = ctx.measureText(kicker).width + 56;
    ctx.fillStyle = COLORS.brand;
    roundRectPath(ctx, CENTER_X - pillWidth / 2, 272, pillWidth, 54, 27);
    ctx.fill();
    ctx.fillStyle = COLORS.navy900;
    ctx.fillText(kicker, CENTER_X, 300);
    ctx.restore();
}

/**
 * Draws the title (display font, up to two lines) and an optional subtitle.
 * Returns the y just below the subtitle, where the panel may start.
 */
function drawTitleBlock(
    ctx: CanvasRenderingContext2D,
    fonts: Fonts,
    title: string,
    subtitle: string | null,
): number {
    ctx.save();
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    let size = 64;
    let lines: string[] = [];
    while (size >= 44) {
        setFont(ctx, 400, size, fonts.lalezar);
        lines = wrapLines(ctx, title, CONTENT_WIDTH, 2);
        if (lines.every((line) => ctx.measureText(line).width <= CONTENT_WIDTH)) break;
        size -= 4;
    }
    const lineHeight = size * 1.18;
    let y = 398;
    ctx.fillStyle = COLORS.ink;
    for (const line of lines) {
        ctx.fillText(line, CENTER_X, y);
        y += lineHeight;
    }
    y -= lineHeight;

    if (subtitle) {
        const fitted = fitSingleLine(ctx, subtitle, {
            weight: 500,
            family: fonts.cairo,
            maxSize: 34,
            minSize: 24,
            maxWidth: CONTENT_WIDTH,
        });
        ctx.fillStyle = COLORS.inkMuted;
        y += 56;
        ctx.fillText(fitted.text, CENTER_X, y);
    }
    ctx.restore();
    return y + 44;
}

function drawPanel(ctx: CanvasRenderingContext2D, y: number, height: number): void {
    ctx.save();
    roundRectPath(ctx, MARGIN, y, CONTENT_WIDTH, height, 32);
    ctx.fillStyle = "rgba(18,28,47,0.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
}

/** Centers a panel of the given height between contentTop and the footer. */
function panelY(contentTop: number, panelHeight: number): number {
    const available = FOOTER_TOP - contentTop;
    return contentTop + Math.max(0, (available - panelHeight) / 2);
}

/** Team name centered, wrapped to at most two lines, shrinking if needed. */
function drawTeamName(
    ctx: CanvasRenderingContext2D,
    fonts: Fonts,
    name: string,
    centerY: number,
    maxWidth: number,
): void {
    ctx.save();
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let size = 58;
    let lines: string[] = [];
    while (size >= 36) {
        setFont(ctx, 700, size, fonts.cairo);
        lines = wrapLines(ctx, name, maxWidth, 2);
        if (lines.every((line) => ctx.measureText(line).width <= maxWidth)) break;
        size -= 4;
    }
    const lineHeight = size * 1.25;
    const startY = centerY - ((lines.length - 1) * lineHeight) / 2;
    ctx.fillStyle = COLORS.ink;
    lines.forEach((line, index) => {
        ctx.fillText(line, CENTER_X, startY + index * lineHeight);
    });
    ctx.restore();
}

function drawMatchCard(
    ctx: CanvasRenderingContext2D,
    fonts: Fonts,
    payload: Extract<ShareCardPayload, { kind: "result" | "upcoming" }>,
    contentTop: number,
): void {
    const panelHeight = 560;
    const y = panelY(contentTop, panelHeight);
    drawPanel(ctx, y, panelHeight);

    const innerWidth = CONTENT_WIDTH - 96;
    drawTeamName(ctx, fonts, payload.homeName, y + 118, innerWidth);
    drawTeamName(ctx, fonts, payload.awayName, y + panelHeight - 118, innerWidth);

    const centerY = y + panelHeight / 2;
    if (payload.kind === "result") {
        // Home score sits on the right (RTL reading order), away on the left.
        // The higher score is highlighted in brand orange.
        ctx.save();
        ctx.direction = "ltr";
        ctx.textBaseline = "middle";
        setFont(ctx, 700, 168, fonts.oswald);
        const home = String(payload.homeScore);
        const away = String(payload.awayScore);
        const homeWidth = ctx.measureText(home).width;
        const awayWidth = ctx.measureText(away).width;
        setFont(ctx, 700, 84, fonts.oswald);
        const dashWidth = ctx.measureText("–").width;
        const gap = 36;
        const totalWidth = homeWidth + awayWidth + dashWidth + gap * 2;
        const rightEdge = CENTER_X + totalWidth / 2;

        setFont(ctx, 700, 168, fonts.oswald);
        ctx.textAlign = "right";
        ctx.fillStyle = payload.homeScore > payload.awayScore ? COLORS.brand : COLORS.ink;
        ctx.fillText(home, rightEdge, centerY);
        ctx.textAlign = "left";
        ctx.fillStyle = payload.awayScore > payload.homeScore ? COLORS.brand : COLORS.ink;
        ctx.fillText(away, CENTER_X - totalWidth / 2, centerY);

        setFont(ctx, 700, 84, fonts.oswald);
        ctx.textAlign = "center";
        ctx.fillStyle = COLORS.inkMuted;
        ctx.fillText("–", rightEdge - homeWidth - gap - dashWidth / 2, centerY);
        ctx.restore();
    } else {
        // «ضد» badge between the two names.
        ctx.save();
        ctx.beginPath();
        ctx.arc(CENTER_X, centerY, 58, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(242,106,27,0.14)";
        ctx.fill();
        ctx.strokeStyle = COLORS.brand;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.direction = "rtl";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        setFont(ctx, 700, 42, fonts.cairo);
        ctx.fillStyle = COLORS.brand;
        ctx.fillText("ضد", CENTER_X, centerY + 2);
        ctx.restore();
    }
}

function drawRowSurface(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    highlighted: boolean,
): void {
    ctx.save();
    roundRectPath(ctx, x, y, width, height, 20);
    ctx.fillStyle = highlighted ? "rgba(242,106,27,0.14)" : "rgba(255,255,255,0.045)";
    ctx.fill();
    ctx.strokeStyle = highlighted ? "rgba(242,106,27,0.5)" : "rgba(255,255,255,0.07)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
}

/**
 * Shared list layout for «today» and «leader»: rows stretch to fill the
 * space between the title block and the footer, whatever the row count.
 */
function listLayout(
    contentTop: number,
    count: number,
): { panelTop: number; panelHeight: number; rowHeight: number; gap: number; padding: number } {
    const padding = 40;
    const gap = 14;
    const available = FOOTER_TOP - contentTop;
    const idealRow = 104;
    const needed = padding * 2 + count * idealRow + Math.max(0, count - 1) * gap;
    const rowHeight =
        needed <= available
            ? idealRow
            : Math.max(62, (available - padding * 2 - Math.max(0, count - 1) * gap) / count);
    const panelHeight = padding * 2 + count * rowHeight + Math.max(0, count - 1) * gap;
    return { panelTop: panelY(contentTop, panelHeight), panelHeight, rowHeight, gap, padding };
}

function drawEmptyPanel(
    ctx: CanvasRenderingContext2D,
    fonts: Fonts,
    contentTop: number,
    text: string,
): void {
    const panelHeight = 260;
    const y = panelY(contentTop, panelHeight);
    drawPanel(ctx, y, panelHeight);
    ctx.save();
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    setFont(ctx, 500, 38, fonts.cairo);
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText(ellipsize(ctx, text, CONTENT_WIDTH - 96), CENTER_X, y + panelHeight / 2);
    ctx.restore();
}

function drawTodayCard(
    ctx: CanvasRenderingContext2D,
    fonts: Fonts,
    payload: Extract<ShareCardPayload, { kind: "today" }>,
    contentTop: number,
): void {
    const matches = payload.matches.slice(0, 6);
    if (matches.length === 0) {
        drawEmptyPanel(ctx, fonts, contentTop, "لا توجد مباريات في هذا اليوم");
        return;
    }
    const { panelTop, panelHeight, rowHeight, gap, padding } = listLayout(
        contentTop,
        matches.length,
    );
    drawPanel(ctx, panelTop, panelHeight);

    const rowX = MARGIN + padding;
    const rowWidth = CONTENT_WIDTH - padding * 2;
    matches.forEach((match, index) => {
        const rowY = panelTop + padding + index * (rowHeight + gap);
        const centerY = rowY + rowHeight / 2;
        drawRowSurface(ctx, rowX, rowY, rowWidth, rowHeight, false);

        // Label chip (time / score) on the left, names right-aligned (RTL start).
        let chipWidth = 0;
        if (match.label.trim()) {
            const fitted = fitSingleLine(ctx, match.label.trim(), {
                weight: 700,
                family: fonts.cairo,
                maxSize: 30,
                minSize: 22,
                maxWidth: 260,
            });
            chipWidth = ctx.measureText(fitted.text).width + 44;
            const chipHeight = Math.min(52, rowHeight - 24);
            ctx.save();
            roundRectPath(
                ctx,
                rowX + 24,
                centerY - chipHeight / 2,
                chipWidth,
                chipHeight,
                chipHeight / 2,
            );
            ctx.fillStyle = "rgba(242,106,27,0.16)";
            ctx.fill();
            ctx.strokeStyle = "rgba(242,106,27,0.45)";
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.direction = "rtl";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = COLORS.amber;
            ctx.fillText(fitted.text, rowX + 24 + chipWidth / 2, centerY + 1);
            ctx.restore();
        }

        const namesMaxWidth = rowWidth - 56 - (chipWidth ? chipWidth + 44 : 0);
        const fitted = fitSingleLine(ctx, `${match.homeName} × ${match.awayName}`, {
            weight: 700,
            family: fonts.cairo,
            maxSize: 40,
            minSize: 27,
            maxWidth: namesMaxWidth,
        });
        ctx.save();
        ctx.direction = "rtl";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.ink;
        ctx.fillText(fitted.text, rowX + rowWidth - 28, centerY + 1);
        ctx.restore();
    });
}

/** Arabic plural for «نقطة» next to a points total. */
function pointsUnit(points: number): string {
    if (points === 1) return "نقطة";
    if (points === 2) return "نقطتان";
    if (points >= 3 && points <= 10) return "نقاط";
    return "نقطة";
}

function drawLeaderCard(
    ctx: CanvasRenderingContext2D,
    fonts: Fonts,
    payload: Extract<ShareCardPayload, { kind: "leader" }>,
    contentTop: number,
): void {
    const rows = payload.rows.slice(0, 8);
    if (rows.length === 0) {
        drawEmptyPanel(ctx, fonts, contentTop, "لا توجد بيانات ترتيب بعد");
        return;
    }
    const { panelTop, panelHeight, rowHeight, gap, padding } = listLayout(contentTop, rows.length);
    drawPanel(ctx, panelTop, panelHeight);

    const rowX = MARGIN + padding;
    const rowWidth = CONTENT_WIDTH - padding * 2;
    rows.forEach((row, index) => {
        const rowY = panelTop + padding + index * (rowHeight + gap);
        const centerY = rowY + rowHeight / 2;
        const isFirst = row.rank === 1;
        drawRowSurface(ctx, rowX, rowY, rowWidth, rowHeight, isFirst);

        // Rank circle on the right (RTL start).
        const radius = Math.min(34, rowHeight / 2 - 10);
        const rankCenterX = rowX + rowWidth - 28 - radius;
        ctx.save();
        ctx.beginPath();
        ctx.arc(rankCenterX, centerY, radius, 0, Math.PI * 2);
        ctx.fillStyle = isFirst ? COLORS.brand : "rgba(255,255,255,0.09)";
        ctx.fill();
        ctx.direction = "ltr";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        setFont(ctx, 700, Math.round(radius * 1.05), fonts.oswald);
        ctx.fillStyle = isFirst ? COLORS.navy900 : COLORS.inkSoft;
        ctx.fillText(String(row.rank), rankCenterX, centerY + 1);
        ctx.restore();

        // Points cluster on the left: number, then its Arabic unit to its left.
        const unit = pointsUnit(row.points);
        setFont(ctx, 500, 26, fonts.cairo);
        const unitWidth = ctx.measureText(unit).width;
        setFont(ctx, 700, 46, fonts.oswald);
        const pointsText = String(row.points);
        const pointsWidth = ctx.measureText(pointsText).width;
        const clusterLeft = rowX + 28;
        ctx.save();
        ctx.textBaseline = "middle";
        ctx.textAlign = "right";
        ctx.direction = "rtl";
        setFont(ctx, 500, 26, fonts.cairo);
        ctx.fillStyle = COLORS.inkMuted;
        ctx.fillText(unit, clusterLeft + unitWidth, centerY + 2);
        ctx.direction = "ltr";
        setFont(ctx, 700, 46, fonts.oswald);
        ctx.fillStyle = isFirst ? COLORS.brand : COLORS.ink;
        ctx.fillText(pointsText, clusterLeft + unitWidth + 14 + pointsWidth, centerY + 1);
        ctx.restore();

        // Team name between the rank circle and the points cluster.
        const nameRight = rankCenterX - radius - 26;
        const nameMaxWidth = nameRight - (clusterLeft + unitWidth + 14 + pointsWidth + 28);
        const fitted = fitSingleLine(ctx, row.teamName, {
            weight: 700,
            family: fonts.cairo,
            maxSize: 40,
            minSize: 27,
            maxWidth: Math.max(120, nameMaxWidth),
        });
        ctx.save();
        ctx.direction = "rtl";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.ink;
        ctx.fillText(fitted.text, nameRight, centerY + 1);
        ctx.restore();
    });
}

function drawFooter(ctx: CanvasRenderingContext2D, fonts: Fonts): void {
    ctx.save();
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    setFont(ctx, 700, 30, fonts.oswald);
    // letterSpacing is supported in Chromium; harmless where ignored.
    try {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "6px";
    } catch {
        // Older engines simply draw without tracking.
    }
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText("EGY BASKETBALL", CENTER_X, 1298);
    ctx.restore();
}

const KICKERS: Record<ShareCardPayload["kind"], string> = {
    result: "نتيجة مباراة",
    upcoming: "مباراة قادمة",
    today: "اليوم",
    leader: "صدارة الترتيب",
};

/**
 * Generates the share image as a PNG Blob (1080×1350).
 * Must run in the browser (it uses document/canvas).
 */
export async function generateShareCard(payload: ShareCardPayload): Promise<Blob> {
    const [fonts, logo] = await Promise.all([resolveFonts(), loadLogo()]);

    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        throw new Error("Canvas is not available in this browser.");
    }

    drawBackground(ctx);
    drawHeader(ctx, fonts, logo, KICKERS[payload.kind]);

    switch (payload.kind) {
        case "result": {
            const contentTop = drawTitleBlock(ctx, fonts, payload.competition, payload.dateLabel);
            drawMatchCard(ctx, fonts, payload, contentTop);
            break;
        }
        case "upcoming": {
            const subtitle = payload.timeLabel
                ? `${payload.dateLabel} • ${payload.timeLabel}`
                : payload.dateLabel;
            const contentTop = drawTitleBlock(ctx, fonts, payload.competition, subtitle);
            drawMatchCard(ctx, fonts, payload, contentTop);
            break;
        }
        case "today": {
            const contentTop = drawTitleBlock(ctx, fonts, "مباريات اليوم", payload.dateLabel);
            drawTodayCard(ctx, fonts, payload, contentTop);
            break;
        }
        case "leader": {
            const contentTop = drawTitleBlock(ctx, fonts, payload.competition, payload.groupLabel);
            drawLeaderCard(ctx, fonts, payload, contentTop);
            break;
        }
    }

    drawFooter(ctx, fonts);

    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (blob) {
                resolve(blob);
            } else {
                reject(new Error("Could not create the share image."));
            }
        }, "image/png");
    });
}
