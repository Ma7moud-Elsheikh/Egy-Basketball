import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import logo from "@/assets/brand/logo.png";
import { siteConfig } from "@/config/site";

// The image shown when a link to the site is shared (WhatsApp, Facebook, X...).
// It is drawn with code, so it is always sharp and never has broken Arabic letters:
// only the Latin wordmark is used. It is prerendered at build time.

const WIDTH = 1200;
const HEIGHT = 630;
const LOGO_HEIGHT = 280;

export async function GET() {
    const file = await readFile(join(process.cwd(), "src/assets/brand/logo.png"));
    const logoSrc = `data:image/png;base64,${file.toString("base64")}`;
    // The size comes from the real file, so the logo is never stretched
    const logoWidth = Math.round((logo.width / logo.height) * LOGO_HEIGHT);

    const [firstWord, ...otherWords] = siteConfig.name.toUpperCase().split(" ");

    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 56,
                    padding: 64,
                    background: "linear-gradient(135deg, #0b1220 0%, #121c2f 60%, #1b2842 100%)",
                }}
            >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoSrc} width={logoWidth} height={LOGO_HEIGHT} alt="" />

                <div style={{ display: "flex", flexDirection: "column" }}>
                    <div style={{ display: "flex", fontSize: 108, letterSpacing: 4, color: "#f4f7fb" }}>
                        <span>{firstWord}</span>
                        <span style={{ color: "#f26a1b", marginLeft: 24 }}>{otherWords.join(" ")}</span>
                    </div>
                    <div style={{ display: "flex", fontSize: 40, color: "#9aa7bd", marginTop: 12 }}>
                        {siteConfig.taglineEn}
                    </div>
                </div>
            </div>
        ),
        { width: WIDTH, height: HEIGHT },
    );
}
