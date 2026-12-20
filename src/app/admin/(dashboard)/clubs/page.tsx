import type { Metadata } from "next";
import { ClubsScreen } from "@/components/admin/clubs";

export const metadata: Metadata = { title: "الأندية والفرق" };

export default function AdminPage() {
    return <ClubsScreen />;
}
