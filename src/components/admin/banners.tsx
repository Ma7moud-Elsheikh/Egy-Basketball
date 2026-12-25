"use client";

import { useState } from "react";
import {
    BANNER_OVERRIDES_KEY,
    readBannerOverrides,
} from "@/components/ui/banner-override";
import { ImageUploadField } from "./image-upload";
import { PageHeader } from "./ui";

// Zone + service banner uploads. Demo storage: overrides live on this
// device and show on the public pages in this browser; global publish
// needs the planned backend/object storage (stated in the UI).
const ZONES: [string, string][] = [
    ["القاهرة", "gov-93019aa0"],
    ["الإسكندرية", "gov-a26da63f"],
    ["الجيزة", "gov-593d7ba1"],
    ["الشرقية", "gov-70eaaa7f"],
    ["الغربية", "gov-12aecc71"],
    ["أسيوط", "gov-d9089b01"],
    ["قنا", "gov-b9f26db1"],
    ["الدقهلية", "gov-c4e48a82"],
    ["الإسماعيلية", "gov-20c0f2ee"],
    ["البحيرة", "gov-b7530320"],
    ["بورسعيد", "gov-611cd8e7"],
];
const SERVICES = [
    "أكاديمية العودة للسلة",
    "ارجع للباسكت",
    "سجّل نفسك في الدليل",
    "سجّل ملعبك أو أكاديميتك",
    "الفرص",
    "تعلّم كرة السلة",
];

export function AdminBanners() {
    const [overrides, setOverrides] = useState<Record<string, string>>(() =>
        typeof window === "undefined" ? {} : readBannerOverrides(),
    );

    function set(key: string, value: string) {
        setOverrides((prev) => {
            const next = { ...prev };
            if (value) next[key] = value;
            else delete next[key];
            try {
                window.localStorage.setItem(BANNER_OVERRIDES_KEY, JSON.stringify(next));
            } catch {
                // Quota exceeded: keep UI state, user sees preview only.
            }
            return next;
        });
    }

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="بانرات المناطق والخدمات"
                description="ارفع بانر من جهازك لكل منطقة وخدمة. الحفظ الحالي على هذا الجهاز ويظهر في الموقع من نفس المتصفح (وضع عرض) لحين ربط التخزين السحابي للنشر العام."
            />
            <section className="flex flex-col gap-4">
                <h2 className="font-display text-xl">بانرات المناطق</h2>
                <div className="grid gap-4 md:grid-cols-2">
                    {ZONES.map(([name, slug]) => (
                        <ImageUploadField
                            key={slug}
                            label={`بانر منطقة ${name}`}
                            value={overrides[`zone:${slug}`] ?? ""}
                            onChange={(value) => set(`zone:${slug}`, value)}
                        />
                    ))}
                </div>
            </section>
            <section className="flex flex-col gap-4">
                <h2 className="font-display text-xl">بانرات الخدمات</h2>
                <div className="grid gap-4 md:grid-cols-2">
                    {SERVICES.map((title) => (
                        <ImageUploadField
                            key={title}
                            label={`بانر خدمة ${title}`}
                            value={overrides[`service:${title}`] ?? ""}
                            onChange={(value) => set(`service:${title}`, value)}
                        />
                    ))}
                </div>
            </section>
        </div>
    );
}
