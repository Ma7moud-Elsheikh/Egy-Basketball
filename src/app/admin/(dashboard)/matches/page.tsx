import type { Metadata } from "next";
import { MatchesScreen } from "@/components/admin/matches";

export const metadata: Metadata = { title: "المباريات" };

export default function AdminPage() {
    return <MatchesScreen />;
}
