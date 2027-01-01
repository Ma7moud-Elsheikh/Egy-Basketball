import type { NextConfig } from "next";
import { legacyRedirects } from "./src/lib/legacy-redirects";

// Security headers for every route, plus extra no-store/noindex headers
// for the admin area. See docs/ADMIN_SECURITY.md.
//
// CSP note: this is a deliberately careful static policy. Next.js
// injects inline scripts/styles for hydration, so script-src/style-src
// keep 'unsafe-inline'; a nonce-based strict CSP would force dynamic
// rendering on every page and fight cacheComponents' static shell.
// Everything else is locked to 'self' except OpenStreetMap map tiles
// (the only external resource the site loads). 'unsafe-eval' and the
// HMR websocket are development-only; HSTS and upgrade-insecure-requests
// are production-only so local http://localhost keeps working.

const isDev = process.env.NODE_ENV === "development";

// Map tile provider is switchable by env (Stage 4, docs/MAPS_TILES.md):
// NEXT_PUBLIC_TILE_URL=https://tiles.example.com/{z}/{x}/{y}.png
// The CSP img-src must allow that origin or tiles silently break.
const tileOrigin = (() => {
  try {
    return new URL(
      (process.env.NEXT_PUBLIC_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png")
        .replace("{z}", "0")
        .replace("{x}", "0")
        .replace("{y}", "0"),
    ).origin;
  } catch {
    return "https://tile.openstreetmap.org";
  }
})();

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${tileOrigin} https://*.public.blob.vercel-storage.com`,
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ...(isDev
    ? []
    : [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains",
        },
      ]),
];

const adminHeaders = [
  { key: "Cache-Control", value: "no-store" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  images: {
    // Optimization OFF (Mahmoud, 2026-12-29; re-checked stage 2,
    // 2026-12-31): images are served as-is so Vercel does not consume
    // the free Image Optimization quota (75% of 5,000 transformations
    // was already used). Re-enabling is still NOT safe on the free
    // plan: 1,762 public images × several widths each would blow past
    // 5,000 transformations on first crawl. Instead the originals
    // themselves were compressed in place (scripts/compress-images.mjs:
    // 71.5 MB -> 43.0 MB total, brand logo 389 KB -> 36 KB, largest
    // single image now ~147 KB), so as-is serving is cheap. Re-enable
    // only on a paid plan.
    unoptimized: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Permanent redirects for legacy URLs (see src/lib/legacy-redirects.ts).
  async redirects() {
    return legacyRedirects;
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Public images have stable (unhashed) names, so no immutable:
        // a day of browser/CDN cache with a week of stale-while-
        // revalidate cuts repeat-visit bandwidth hard, while a
        // replaced image still propagates within a day.
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        // Tesseract engine files (14 MB) only change when the package
        // is upgraded; long cache keeps repeat OCR opens free. They
        // load on demand from the stats screen only, never publicly.
        source: "/tesseract/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=2592000",
          },
        ],
      },
      { source: "/admin", headers: adminHeaders },
      { source: "/admin/:path*", headers: adminHeaders },
      { source: "/api/admin", headers: adminHeaders },
      { source: "/api/admin/:path*", headers: adminHeaders },
    ];
  },
};

export default nextConfig;
