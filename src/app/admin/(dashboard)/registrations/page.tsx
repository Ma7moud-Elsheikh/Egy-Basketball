import type { Metadata } from "next";
import { RegistrationsScreen } from "@/components/admin/registrations";

export const metadata: Metadata = { title: "التسجيلات" };

export default function AdminPage() {
    return <RegistrationsScreen />;
}
