import type { Metadata } from "next";
import type { ReactNode } from "react";

// Admin area (dashboard + login). Never indexed, never linked from the
// public site navigation or sitemap; the public header/footer are hidden
// on these routes by SiteChrome in the root layout. Access is gated by
// src/proxy.ts — see docs/ADMIN_SECURITY.md. The dashboard chrome
// (AdminProvider/AdminShell) lives in (dashboard)/layout.tsx so the
// login page renders without it.
export const metadata: Metadata = {
    title: {
        default: "داشبورد الإدارة",
        template: "%s | داشبورد الإدارة",
    },
    description: "لوحة إدارة Egy Basketball في وضع العرض المحلي.",
    robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
    return children;
}
