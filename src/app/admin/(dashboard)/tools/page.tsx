import type { Metadata } from "next";
import { ToolsScreen } from "@/components/admin/tools";

export const metadata: Metadata = { title: "التصويت والمشاركة" };

export default function AdminPage() {
    return <ToolsScreen />;
}
