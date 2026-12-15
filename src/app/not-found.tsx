import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
    title: "الصفحة غير موجودة",
};

// Shown for unknown URLs. Pages that are not built yet also land here for now.
export default function NotFound() {
    return (
        <main className="mx-auto flex max-w-2xl flex-col items-center gap-6 px-4 py-16 sm:px-6">
            <p className="font-score text-7xl font-bold text-brand" aria-hidden="true">
                404
            </p>
            <EmptyState
                className="w-full"
                title="الصفحة غير موجودة"
                description="الرابط الذي تبحث عنه غير متاح، أو ربما تم نقله."
                action={<Button href={routes.home}>العودة للرئيسية</Button>}
            />
        </main>
    );
}
