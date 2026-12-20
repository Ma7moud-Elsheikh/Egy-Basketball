import type { Metadata } from "next";
import { NewsScreen } from "@/components/admin/news";

export const metadata: Metadata = { title: "الأخبار" };

export default function AdminPage() {
    return <NewsScreen />;
}
