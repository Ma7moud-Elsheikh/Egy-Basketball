import type { Metadata } from "next";
import { AdminBanners } from "@/components/admin/banners";

export const metadata: Metadata = { title: "بانرات المناطق والخدمات" };

export default function AdminBannersPage() {
    return <AdminBanners />;
}
