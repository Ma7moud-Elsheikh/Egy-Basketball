import type { Metadata, Viewport } from "next";
import { Cairo, Lalezar, Oswald } from "next/font/google";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { SiteChrome } from "@/components/layout/site-chrome";
import { siteConfig } from "@/config/site";
import { OG_IMAGE_PATH } from "@/lib/seo";
import "./globals.css";

// Body text and UI font (Arabic + Latin). Only the weights the UI
// actually uses (400/500/700, one 800 in stats) — Stage 4 font review:
// the default variable range shipped every weight to every visitor.
const cairo = Cairo({
    subsets: ["arabic", "latin"],
    weight: ["400", "500", "700", "800"],
    variable: "--font-cairo",
    display: "swap",
});

// Display font for large Arabic headings (single weight)
const lalezar = Lalezar({
    subsets: ["arabic", "latin"],
    weight: "400",
    variable: "--font-lalezar",
    display: "swap",
});

// Condensed Latin font for scores and the wordmark
const oswald = Oswald({
    subsets: ["latin"],
    weight: ["500", "600", "700"],
    variable: "--font-oswald",
    display: "swap",
});

const defaultTitle = `${siteConfig.name} | ${siteConfig.taglineAr}`;

export const metadata: Metadata = {
    // Resolves relative URLs (canonical links, Open Graph) into full URLs
    metadataBase: new URL(siteConfig.url),
    applicationName: siteConfig.name,
    title: {
        default: defaultTitle,
        template: `%s | ${siteConfig.name}`,
    },
    description: siteConfig.description,
    // While indexing is not allowed (fake or staging data), no page is indexed or followed
    robots: siteConfig.seo.allowIndexing ? undefined : { index: false, follow: false },
    openGraph: {
        type: "website",
        siteName: siteConfig.name,
        locale: siteConfig.ogLocale,
        title: defaultTitle,
        description: siteConfig.description,
        images: [{ url: OG_IMAGE_PATH, width: 1200, height: 630, alt: siteConfig.name }],
    },
    twitter: {
        card: "summary_large_image",
        title: defaultTitle,
        description: siteConfig.description,
        images: [OG_IMAGE_PATH],
    },
};

export const viewport: Viewport = {
    themeColor: "#0b1220",
    colorScheme: "dark",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="ar" dir="rtl">
            <body
                className={`${cairo.variable} ${lalezar.variable} ${oswald.variable} flex min-h-dvh flex-col font-sans antialiased`}
            >
                {/* Lets keyboard and screen reader users jump past the header */}
                <a
                    href="#main-content"
                    className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[60] focus:rounded-chip focus:bg-brand focus:px-4 focus:py-2 focus:font-bold focus:text-navy-900"
                >
                    انتقل إلى المحتوى
                </a>

                {/* Public chrome is hidden on /admin (dashboard has its own) */}
                <SiteChrome>
                    <Header />
                </SiteChrome>

                {/* Each page renders its own <main> inside this wrapper */}
                <div id="main-content" tabIndex={-1} className="flex-1 outline-none">
                    {children}
                </div>

                <SiteChrome>
                    <Footer />
                </SiteChrome>
            </body>
        </html>
    );
}
