import type { Metadata } from "next";
import arenaBanner from "@/assets/images/banner-arena.webp";
import { FollowingView } from "@/components/following/following-view";
import { PageBanner } from "@/components/ui/page-banner";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "متابعاتي",
    description: "مباريات ونتائج الفرق والأندية اللي بتتابعها، محفوظة على جهازك من غير حساب.",
    path: routes.following,
    // Per-visitor / form page: never indexed (Stage 4), matching its sitemap exclusion.
    noIndex: true,
});

// Follows live in the visitor's localStorage, so the content is client-side.
export default function FollowingPage() {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={arenaBanner}
                title="متابعاتي"
                description="مباريات ونتائج فرقك وأنديتك في مكان واحد، من غير حساب."
            />
            <FollowingView />
        </main>
    );
}
