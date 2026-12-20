import type { ReactNode } from "react";
import { AdminProvider } from "@/components/admin/admin-provider";
import { AdminShell } from "@/components/admin/admin-shell";

// Dashboard chrome for the signed-in admin pages. The login page sits
// outside this route group so it renders without the data provider
// (which fetches the protected seed API) or the sidebar shell.
export default function AdminDashboardLayout({ children }: { children: ReactNode }) {
    return (
        <AdminProvider>
            <AdminShell>{children}</AdminShell>
        </AdminProvider>
    );
}
