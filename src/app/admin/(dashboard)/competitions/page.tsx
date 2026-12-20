import type { Metadata } from "next";
import { CompetitionsScreen } from "@/components/admin/competitions";

export const metadata: Metadata = { title: "البطولات" };

export default function AdminPage() {
    return <CompetitionsScreen />;
}
