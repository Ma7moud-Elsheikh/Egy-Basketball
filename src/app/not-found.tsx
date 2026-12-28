import type { Metadata } from "next";
import { SearchField } from "@/components/layout/search-field";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
    title: "الصفحة غير موجودة",
};

// Shown for unknown URLs. The root layout already wraps this in the site
// header/footer (with navigation and search); the search box and quick
// links here keep a lost visitor one tap from real content (batch 7).
export default function NotFound() {
    return (
        <main className="mx-auto flex max-w-2xl flex-col items-center gap-6 px-4 py-16 sm:px-6">
            <p className="font-score text-7xl font-bold text-brand" aria-hidden="true">
                404
            </p>
            <EmptyState
                className="w-full"
                title="الصفحة غير موجودة"
                description="الرابط الذي تبحث عنه غير متاح، أو ربما تم نقله. جرّب البحث أو تصفح الأقسام الرئيسية."
                action={<Button href={routes.home}>العودة للرئيسية</Button>}
            />
            <SearchField id="not-found-search" className="w-full max-w-md" />
            <nav aria-label="أقسام رئيسية" className="flex flex-wrap justify-center gap-2">
                <Button href={routes.matches} variant="secondary">
                    المباريات
                </Button>
                <Button href={routes.competitions} variant="secondary">
                    البطولات
                </Button>
                <Button href={routes.clubs} variant="secondary">
                    الأندية
                </Button>
                <Button href={routes.news} variant="secondary">
                    الأخبار
                </Button>
            </nav>
        </main>
    );
}
