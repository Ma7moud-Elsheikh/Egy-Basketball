import type { Metadata } from "next";
import { FormPage } from "@/components/forms/form-page";
import { academyForm } from "@/lib/forms";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "أكاديمية العودة للسلة",
    description: "احجز تقييمك المجاني في أكاديمية العودة للسلة للتدريب الخاص والمجموعات الصغيرة.",
    path: routes.academy,
    // Per-visitor / form page: never indexed (Stage 4), matching its sitemap exclusion.
    noIndex: true,
});

export default function Page() {
    return <FormPage def={academyForm} />;
}
