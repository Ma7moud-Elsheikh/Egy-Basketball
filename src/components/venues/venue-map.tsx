"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

type VenueMapProps = {
    latitude: number;
    longitude: number;
    /** Venue name: used for the marker title and the accessible label. */
    name: string;
    /** Sets the height of the map, for example "h-72 sm:h-96". */
    className?: string;
};

// OpenStreetMap tiles. They are free for light use; before launch, review the tile usage
// policy and consider a tile provider that fits the expected traffic.
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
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

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        let cancelled = false;
        let cleanup: (() => void) | undefined;

        void import("leaflet").then((L) => {
            // The component may have unmounted (or re-run) while the library was loading
            if (cancelled) return;

            const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

            const map = L.map(container, {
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

            L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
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
        });

        return () => {
            cancelled = true;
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
        </div>
    );
}
