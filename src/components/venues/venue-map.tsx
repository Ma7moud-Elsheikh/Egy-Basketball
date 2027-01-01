"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";

type VenueMapProps = {
    latitude: number;
    longitude: number;
    /** Venue name: used for the marker title and the accessible label. */
    name: string;
    /** Sets the height of the map, for example "h-72 sm:h-96". */
    className?: string;
};

// Map tiles (Stage 4, docs/MAPS_TILES.md): OpenStreetMap's public tile
// server is for light use under its usage policy — it is NOT a free
// CDN for heavy traffic. The provider is switchable without code:
// NEXT_PUBLIC_TILE_URL + NEXT_PUBLIC_TILE_ATTRIBUTION in the hosting
// env (CSP img-src follows automatically in next.config.ts). Until a
// provider decision is made, requests are kept minimal: the map only
// initializes when scrolled into view, zoom is capped, tiles update
// when idle, and a tile failure shows a fallback instead of a blank box.
const TILE_URL =
    process.env.NEXT_PUBLIC_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
    process.env.NEXT_PUBLIC_TILE_ATTRIBUTION ??
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Turns the light map tiles into a dark map that fits the site theme.
const DARK_TILE_FILTER = "invert(1) hue-rotate(180deg) brightness(0.95) contrast(0.9)";

// Marker drawn as an inline SVG, so no image files are needed.
// The fill matches the brand color token. The content is a constant, never user data.
const PIN_HTML =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 30" width="32" height="40" aria-hidden="true">' +
    '<path d="M12 29s10-9.1 10-17A10 10 0 0 0 2 12c0 7.9 10 17 10 17z" fill="#f26a1b" stroke="#0b1220" stroke-width="1.5"/>' +
    '<circle cx="12" cy="12" r="4" fill="#0b1220"/></svg>';

// An interactive map with one marker. Leaflet is loaded in the browser only, after the page
// is shown, so it never runs on the server and does not slow down the first render.
export function VenueMap({
    latitude,
    longitude,
    name,
    className = "h-72 sm:h-96",
}: VenueMapProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [tilesFailed, setTilesFailed] = useState(false);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const element: HTMLDivElement = container;

        // Lazy: no Leaflet, no tile requests until the map is near the
        // viewport (most venue-page visitors never scroll to it).
        let started = false;
        const start = () => {
            if (started) return;
            started = true;
            void init();
        };
        const observer =
            typeof IntersectionObserver !== "undefined"
                ? new IntersectionObserver(
                      (entries, obs) => {
                          if (entries.some((entry) => entry.isIntersecting)) {
                              obs.disconnect();
                              start();
                          }
                      },
                      { rootMargin: "200px" },
                  )
                : null;
        if (observer) observer.observe(container);
        else start();

        let cleanup: (() => void) | undefined;
        let cancelled = false;
        async function init() {

        const L = await import("leaflet").catch(() => null);
        {
            if (!L) {
                if (!cancelled) setTilesFailed(true);
                return;
            }
            // The component may have unmounted (or re-run) while the library was loading
            if (cancelled) return;

            const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

            const map = L.map(element, {
                center: [latitude, longitude],
                zoom: 15,
                // The page must stay scrollable: no zoom on wheel scroll, no one-finger drag on phones
                scrollWheelZoom: false,
                dragging: !L.Browser.mobile,
                attributionControl: false,
                zoomAnimation: !reduceMotion,
                fadeAnimation: !reduceMotion,
                markerZoomAnimation: !reduceMotion,
            });

            const tiles = L.tileLayer(TILE_URL, {
                maxZoom: 18,
                attribution: ATTRIBUTION,
                updateWhenIdle: true,
                keepBuffer: 1,
            });
            tiles.on("tileerror", () => {
                if (!cancelled) setTilesFailed(true);
            });
            tiles.addTo(map);
            L.control.attribution({ prefix: false }).addTo(map);

            L.marker([latitude, longitude], {
                icon: L.divIcon({
                    className: "",
                    html: PIN_HTML,
                    iconSize: [32, 40],
                    iconAnchor: [16, 40],
                }),
                // Plain text on purpose: popups accept HTML, and the name comes from the backend
                title: name,
                keyboard: false,
            }).addTo(map);

            const tilePane = map.getPane("tilePane");
            if (tilePane) tilePane.style.filter = DARK_TILE_FILTER;

            cleanup = () => map.remove();
        }
        }

        return () => {
            cancelled = true;
            observer?.disconnect();
            cleanup?.();
        };
    }, [latitude, longitude, name]);

    return (
        // `isolate` keeps Leaflet's high z-index layers below the sticky site header
        <div
            className={`relative isolate overflow-hidden rounded-card border border-white/10 ${className}`}
        >
            <div
                ref={containerRef}
                // Leaflet positions its panes assuming left-to-right, even inside a right-to-left page
                dir="ltr"
                role="region"
                aria-label={`خريطة موقع ${name}`}
                // Same color as the navy-700 token. Inline, because Leaflet's own CSS sets a light background
                style={{ backgroundColor: "#1b2842" }}
                className="size-full"
            />
            {tilesFailed ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-navy-800/90 p-4 text-center">
                    <p className="font-bold">تعذّر تحميل خريطة {name}</p>
                    <a
                        href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=15/${latitude}/${longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center rounded-chip bg-brand px-4 font-bold text-navy-900"
                    >
                        افتح الموقع على الخريطة
                    </a>
                </div>
            ) : null}
        </div>
    );
}
