import type { Metadata } from "next";
import { VenuesScreen } from "@/components/admin/venues";

export const metadata: Metadata = { title: "الملاعب" };

export default function AdminPage() {
    return <VenuesScreen />;
}
